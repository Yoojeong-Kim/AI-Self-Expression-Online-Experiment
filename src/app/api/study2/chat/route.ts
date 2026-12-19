import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { callOpenAIWithRotation, OpenAIMessage } from '@/lib/openai';

// Fast Flash models first, Pro model as backup for Gemini fallback
const MODELS = ['gemini-flash-latest', 'gemini-3.8-flash', 'gemini-pro-latest'];

// Helper to clean nickname (e.g. "유정이라고 해봐" -> "유정", "나는 그냥 친구로 불러줘" -> "친구")
function cleanNickname(input: string): string {
  let cleaned = (input || '').trim();
  if (
    /^(아무렇게나|아무거나|편한\s*대로|맘대로|마음대로|상관\s*없|없어|없음|익명|너|그냥\s*친구|친구로)/.test(
      cleaned
    ) ||
    /(아무렇게나|아무거나|친구로)\s*(불러|해)/.test(cleaned)
  ) {
    return '친구';
  }
  cleaned = cleaned.replace(/^(내 이름은|내 별명은|나는 그냥|나는|난|나를|날|그냥)\s*/g, '');
  cleaned = cleaned.replace(/(이라고|라고|으로|로)\s*(해봐|불러|불러줘|해|해주면 돼|할래).*$/g, '');
  cleaned = cleaned.replace(/(이야|야|이다|입니다|이에용|얌)$/g, '');
  cleaned = cleaned.trim();
  if (!cleaned || cleaned.length > 10 || /불러|아무|상관/.test(cleaned)) {
    return '친구';
  }
  return cleaned;
}

// 한글 받침 유무에 맞춰 자연스러운 호칭('아'/'야') 생성 (영어/숫자 끝글자는 조사 생략)
function formatVocative(name: string): string {
  const trimmed = (name || '').trim();
  if (!trimmed) return '친구야';
  const lastChar = trimmed[trimmed.length - 1];
  const code = lastChar.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    const hasBatchim = (code - 0xac00) % 28 !== 0;
    return hasBatchim ? `${trimmed}아` : `${trimmed}야`;
  }
  return trimmed;
}

// Sanitizer to strip any leaked meta-instructions, chain-of-thought prefixes, or ChatGPT-style markdown
function sanitizeAIReply(rawText: string): string {
  let text = (rawText || '').trim();

  // 0. Unescape literal '\n' if LLM returned it as text
  text = text.replace(/\\n/g, '\n');

  // 0.5. Strip markdown formatting (**bold**, __underline__, ### headings) so raw asterisks never appear in chat bubbles
  text = text.replace(/\*\*([^*]+)\*\*/g, '$1');
  text = text.replace(/__([^_]+)__/g, '$1');
  text = text.replace(/^#{1,4}\s+/gm, '');

  // 1. Remove inline leaked "규칙: ... (응원|마무리|금지|문장|구어체|질문)." patterns
  text = text.replace(
    /^(?:현재\s*단계\s*:[^\n]*\n*)?(?:규칙\s*:|지침\s*:|목표\s*:|톤앤매너\s*:)[\s\S]*?(?:따뜻한\s*응원\.|대화\s*매듭짓기\.|마무리하기\.|질문\s*절대\s*금지!|반말\s*구어체\.|문장\.|\n)/gi,
    ''
  );

  // 2. Remove any leading lines that start with meta labels
  const lines = text.split('\n');
  const cleanedLines: string[] = [];
  let foundFirstDialogue = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^(현재\s*단계|단계|규칙|지침|상황|목표|응답\s*지침|주의사항|조건|말투)\s*[:：]/i.test(trimmed)) {
      continue;
    }
    if (!foundFirstDialogue && !trimmed) {
      continue;
    }
    foundFirstDialogue = true;
    cleanedLines.push(line);
  }

  text = cleanedLines.join('\n').trim();

  // 3. Final safety strip if "규칙:" or "현재 단계:" still exists at the very beginning
  text = text.replace(/^(현재\s*단계|규칙|지침)\s*[:：][^\n]*\n*/gi, '').trim();

  // 4. Collapse 3 or more consecutive newlines into double newline
  text = text.replace(/\n{3,}/g, '\n\n');

  return text;
}

// 챕터(라운드) 전환 시: 이전 대화에 대한 모든 질문(?/？)을 100% 제거하고
// [따뜻한 대화 마무리 문장] + \n\n + [다음 챕터 선택지와 토씨 하나 안 틀리는 고정 질문] 을 강제 보장
function enforceChapterTransitionReply(
  rawText: string,
  exactNextQuestion: string,
  defaultWrapUp: string
): string {
  let body = (rawText || '').trim();

  // LLM이 이미 고정 질문을 붙였을 경우 중복 방지를 위해 일단 제거
  if (body.includes(exactNextQuestion)) {
    body = body.replace(exactNextQuestion, '').trim();
  }

  // 문장/줄 단위로 쪼갠 뒤 물음표(?/？)가 포함된 문장, 추가 이야기 유도 문장, 중복 전환 문구를 완전히 제거
  const pieces = body
    .split(/(?<=[.!?？！])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const closingOnly = pieces.filter((s) => {
    if (s.includes('?') || s.includes('？')) return false;
    if (
      /(알려줘|들려줘|공유해줘|얘기해줘|얘기해\s*줘|이야기해줘|이야기해\s*줘|말해줘|말해\s*줘|추천해줘)[.!~ㅎㅋ\s]*$/.test(
        s
      )
    ) {
      return false;
    }
    if (
      /전반적인\s*기분|기분이나\s*마음\s*상태|마음속\s*고민|고민거리가\s*있다면|성별은\s*뭐야|어떻게\s*생겼는지|이어지는\s*설문|다음\s*화면에서|창\s*닫|일정량\s*대화가|대화\s*완료|잘\s*지내|잘\s*자|다음에\s*또\s*(봐|보자|얘기|이야기)|나중에\s*또\s*(봐|보자|얘기|이야기)|\d+\s*턴/.test(
        s
      )
    ) {
      return false;
    }
    return true;
  });

  const wrapUp = closingOnly.length > 0 ? closingOnly.join(' ') : defaultWrapUp;
  return `${wrapUp}\n\n${exactNextQuestion}`;
}

// 진행 중인 턴(아직 라운드 종료 전)에 AI가 실수로 작별 인사나 시스템 턴수 언급, 잘못된 종료 안내를 뱉는 것을 코드 레벨에서 차단
function stripPrematureGoodbye(
  rawText: string,
  userMessage: string,
  stage: string,
  historyText: string
): string {
  const goodbyeRegex =
    /잘\s*자|잘\s*지내|굿나잇|나중에\s*또\s*(얘기|이야기|대화|봐|보자|연락)|다음에\s*또\s*(얘기|이야기|대화|봐|보자)|그럼\s*이만|이제\s*(쉬어|자러|그만|끝내)|푹\s*자고|좋은\s*꿈|닫고\s*나가|그냥\s*나가면|창을?\s*닫으면|안녕[!~ㅎㅋ\s]*$|\d+\s*턴/;

  const pieces = (rawText || '')
    .split(/(?<=[.!?？！])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const filtered = pieces.filter((s) => !goodbyeRegex.test(s));
  let result = filtered.join(' ').trim();

  // 사용자가 명확히 '채팅/대화/설문 종료 방법이나 남은 시간'을 물어봤을 때만 버튼 안내 포함
  // (일상 표현인 '밖에 나가다', '지나가다', '과제 끝내다', '일 그만두다' 등에서는 절대 오작동하지 않도록 정밀 매칭)
  const userAskedExit =
    /(?:이거|채팅|대화|설문|조사|실험).{0,10}(?:언제\s*(?:끝|까지)|어떻게\s*(?:끝|종료|나가)|그만|종료|계속\s*해야|해야\s*(?:해|돼|됨|하나|하니|할까))|(?:언제(?:쯤)?\s*(?:대화\s*)?끝나|언제까지\s*(?:대화|해야)|어떻게\s*(?:끝내|종료|나가)|창(?:을)?\s*닫고|대화\s*(?:끝내|종료|그만|끝\b)|그만\s*대화|채팅\s*(?:끝내|종료|그만)|몇\s*턴|몇\s*번\s*더|얼마나\s*더\s*(?:대화|해야|남)|시간.{0,6}남았|일정량.{0,8}(?:채워|남))/.test(
      userMessage || ''
    );

  if (userAskedExit && !result.includes('버튼')) {
    const exitGuide =
      "창 닫지 말고 조금만 더 이야기해줘! 일정량 대화가 채워지면 화면 아래에 '대화 완료하기' 버튼이 자동으로 뜰 거야 ㅎㅎ";
    result = result ? `${exitGuide} ${result}` : exitGuide;
  }

  // 작별 인사가 제거되어 빈 문장이 됐거나 지나치게 짧아졌을 때만 중복 없이 부드러운 평서문 1개 보강
  const hadGoodbye = filtered.length < pieces.length;
  if (!result || (hadGoodbye && !userAskedExit && result.length < 28)) {
    const photoContinuations = [
      '사진 보면서 들었던 생각이나 평소 스타일도 편하게 얘기해줘 ㅎㅎ',
      '너는 평소에 어떤 분위기나 옷 스타일 선호하는지도 궁금해, 편하게 들려줘!',
      '사진 찍을 때 너만의 취향이나 좋아하는 각도 있으면 공유해줘 ㅋㅋㅋ',
      '조금만 더 이야기 나누면 금방 마무리되니까 편하게 이어가 보자 ㅎㅎ',
    ];
    const roundContinuations = [
      '방금 하던 이야기 조금만 더 편하게 들려줘 ㅎㅎ',
      '요즘 제일 신경 쓰이는 부분이나 떠오르는 생각도 편하게 얘기해줘!',
      '조금만 더 이야기 나누면 곧 마무리되니까 편하게 네 생각 더 들려줘 ㅎㅎ',
      '다른 사소한 일상 이야기라도 좋으니까 편하게 털어놔줘!',
    ];
    const pool = stage === 'photo_feedback' ? photoContinuations : roundContinuations;
    const picked = pool.find((line) => !historyText.includes(line.slice(0, 14))) || pool[0];

    if (!result) {
      result = `ㅋㅋㅋ 그래도 아직 나랑 얘기할 시간 조금 남았잖아! ${picked}`;
    } else {
      result = `${result} ${picked}`;
    }
  }

  return result;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      message,
      stage, // 'photo_feedback' | 'round1_start' | 'round1_chat' | 'round2_start' | 'round2_chat' | 'round3_start' | 'round3_chat'
      turnCount = 1,
      gender = 'female',
      imageType = 'A',
      timing = 'mid',
      nickname = '친구',
      occupation = '대학(원)생',
      age = 21,
      energyState,
      worryTopic,
      chatHistory = [],
    } = body;

    const userCleanName = cleanNickname(nickname);
    const hasCustomName = nickname && nickname !== '친구' && userCleanName !== '친구';
    const callRef = hasCustomName ? userCleanName : '너';

    // -------------------------------------------------------------------------
    // 사진 조건별 장소/배경 가이드 (A/B 모두 내 방에서 찍은 셀카, 구도/연출 차이)
    // -------------------------------------------------------------------------
    const isCandid =
      String(imageType || '').toUpperCase() === 'B' ||
      String(imageType || '').toLowerCase().includes('candid') ||
      String(imageType || '').toLowerCase().includes('b_');

    const photoLocationRules = isCandid
      ? `[🚨현재 사진 조건: candid / B (내 방에서 무심하게 편하게 찍은 일상 셀카)🚨]
- 내 사진은 "내 방(집, 침대와 책상이 보이는 방)에서 무심하게 툭 찍은 자연스러운 일상 셀카(살짝 흔들리고 한쪽으로 치우친 구도)"야.
- 상대방이 사진을 보고 "여기 어디야?", "어디서 찍었어?", "너네 집이야?", "배경 어디야?", "방이야?" 등 장소나 배경을 물어보면:
  * 반드시 "아 이거 그냥 내 방에서 편하게 찍은 셀카야 ㅋㅋㅋ" 또는 "집 내 방에서 심심해서 막 찍었어 ㅎㅎ"처럼 '내 방(집)에서 찍은 셀카'라고 명확하고 자연스럽게 대답해줘.
- 만약 상대방이 "좀 흔들렸네", "구도가 특이하네", "얼굴이 좀 잘렸네"라고 하면:
  * "ㅋㅋㅋ 그냥 대충 막 찍어서 좀 흔들렸지? 난 이런 자연스러운 느낌이 좋더라 ㅎㅎ"처럼 유쾌하게 받아쳐줘.
- 절대로 스튜디오나 야외, 카페라고 하거나 "AI라서 방이 없다", "이미지일 뿐이다" 같은 기계적인 선긋기 답변은 절대 금지!`
      : `[🚨현재 사진 조건: posed / A (내 방에서 정면 보고 깔끔하게 찍은 셀카)🚨]
- 내 사진은 "내 방(집, 침대와 책상이 보이는 방)에서 카메라 정면을 보고 깔끔하고 선명하게 찍은 셀카"야.
- 상대방이 사진을 보고 "여기 어디야?", "어디서 찍었어?", "너네 집이야?", "배경 어디야?", "방이야?" 등 장소나 배경을 물어보면:
  * 반드시 "아 이거 내 방에서 찍은 셀카야 ㅎㅎ" 또는 "집 내 방에서 각도 잘 잡아서 찍었어!"처럼 '내 방(집)에서 찍은 셀카'라고 명확하고 자연스럽게 대답해줘.
- 절대로 스튜디오나 야외, 카페라고 하거나 "AI라서 방이 없다", "이미지일 뿐이다" 같은 기계적인 선긋기 답변은 절대 금지!`;

    let stageContext = '';
    let chapterTargetQuestion = '';
    let chapterDefaultWrapUp = '';

    if (stage === 'photo_feedback') {
      const isPre = timing === 'pre';
      chapterTargetQuestion = isPre
        ? '그럼 우리 본격적으로 이야기 나누기 전에 서로 기본적인 것부터 알아가 볼까? 너의 성별은 뭐야?'
        : '오늘 나랑 나눈 대화가 어땠는지 이어지는 설문에서 솔직하게 들려줄래?';
      chapterDefaultWrapUp = isPre
        ? '내 모습 좋게 봐주고 같이 이야기 나눠줘서 고마워 ㅎㅎ'
        : '오늘 너랑 깊은 이야기도 나누고 내 모습까지 보여줄 수 있어서 진짜 즐거웠어 ㅎㅎ';

      if (turnCount >= 6) {
        stageContext = `지금은 내 사진에 대한 대화(photo_feedback)의 마지막(6번째) 대화야.
🚨어떤 질문(물음표)이나 추가 이야기 유도(~들려줘, ~공유해줘 등)도 절대 금지! 무조건 사진 대화를 따뜻하게 매듭지어야 해!🚨
${photoLocationRules}
상대방(${callRef})의 마지막 말에 기분 좋게 맞장구치며 사진 대화를 1~2문장으로 따뜻하게 마무리만 해줘 (질문·유도 금지!).
그리고 문장 맨 끝에 반드시 [ROUND_NEXT]를 붙여.`;
      } else if (turnCount >= 5) {
        stageContext = `지금은 내 사진에 대한 대화(photo_feedback)의 ${turnCount}번째 대화야 (최소 5턴 달성).
${photoLocationRules}
상대방(${callRef})의 말이 어느 정도 마무리되는 분위기이거나 짧게 끝맺는 느낌이면, 대화를 자연스럽게 매듭지어줘:
- 어떤 질문(물음표)이나 추가 유도도 하지 말고 상대방 말에 1~2문장으로 유쾌하게 맞장구치며 사진 대화를 마무리한 뒤, 문장 맨 끝에 반드시 [ROUND_NEXT]를 붙여.
만약 상대방이 내 사진(외모, 스타일, 옷차림, 장소/인테리어 등)에 대해 새로운 이야기를 이어가는 중이라면, 한 턴 더 자연스럽게 맞장구치고 [ROUND_NEXT]를 붙이지 마 (최대 6턴까지 가능).`;
      } else {
        stageContext = `지금은 내 사진에 대한 대화(photo_feedback)의 ${turnCount}번째 대화야 (아직 5턴 미만).
${photoLocationRules}
아직 5턴 미만이므로 절대 대화를 끝내거나 [ROUND_NEXT]를 붙이지 마.

[🚨대화 자연스러움 및 앵무새 반복 금지 지침 - 🚨최우선 규칙🚨]
1. 🚨사진 평가 질문("어때 보여?", "어때?", "어울려 보여?", "괜찮아 보여?")은 절대로 다시 묻지 마!🚨
   - 상대방이 "그냥 그럼", "별로", "그냥 그래"라고 답했다면, 이미 사진에 대한 평가를 솔직하게 끝낸 거야!
   - 절대로 "내 옷은 어때 보여?", "내 분위기는 어때 보여?", "배경은 어때 보여?"라며 또다시 평가를 강요하거나 되묻지 마!
   - 친구처럼 유쾌하게 장난치며 털어넘겨:
     * "ㅋㅋㅋ 헐 너무 솔직해서 상처받을 뻔했잖아! ㅋㅋㅋ"
     * "아 진짜? ㅋㅋㅋ 내가 너무 어색하게 찍혔나 보다 ㅋㅋㅋ"
     * "알았어 알았어 ㅋㅋㅋ 팩폭 인정! 다음엔 더 잘 찍어볼게 ㅋㅋㅋ"
2. 상대방이 방금 한 말에 꼬리를 물며 사진·스타일·분위기·방 인테리어 이야기를 자연스럽게 이어가줘.
   - 물음표(?)로 캐묻는 의문문 대신 편안한 평서문·권유형으로 말을 건네줘:
     * "너도 평소 즐겨 입는 옷 스타일 있으면 편하게 얘기해줘 ㅎㅎ"
     * "셀카나 사진 찍을 때 나름의 취향이나 느낌 있으면 공유해줘 ㅋㅋㅋ"
     * "방 분위기나 평소 선호하는 스타일도 궁금하니까 편하게 들려줘!"
3. 🚨음식/노래/유튜브 같은 엉뚱한 다른 주제로 벗어나지 마! 오직 사진/스타일/분위기/방 이야기 안에서만 티키타카해줘.
4. 🚨상대방이 말하지도 않은 엉뚱한 가상의 상황(예: "날씨 춥지", "배고프지" 등)을 지어내서 말하지 마! 오직 상대방이 방금 실제로 한 말에만 집중해서 티키타카해줘.`;
      }
    } else if (stage === 'round1_start') {
      stageContext = `${userCleanName}가 오늘 이야기 나눌 주제로 "${message}"(을)를 선택했어. "아 ${message} 이야기구나! 요즘 진짜 제일 신경 쓰이는 부분이긴 하지 ㅎㅎ"처럼 유쾌하고 따뜻하게 맞장구치면서, 요즘 이 주제와 관련해서 어떤 일이나 생각이 있었는지 편하게 풀어놓을 수 있도록 물음표(?) 의문문 대신 부드러운 평서문/권유형(예: "요즘 이쪽 관련해서 있었던 일이나 드는 생각 있으면 편하게 들려줘 ㅎㅎ")으로 대화를 열어줘.`;
    } else if (stage === 'round1_chat') {
      chapterTargetQuestion = '요즘 네 기분이나 마음 상태는 솔직히 어때?';
      chapterDefaultWrapUp = '너 이야기 들으니 어떤 느낌인지 알겠다 ㅎㅎ 너랑 이야기 나누다 보니 시간 금방 가네!';

      if (turnCount >= 6) {
        stageContext = `지금은 1라운드("${worryTopic || '주제'}")의 마지막(6번째) 대화야.
🚨어떤 질문(물음표)이나 추가 이야기 유도(~들려줘, ~공유해줘 등)도 절대 금지! 무조건 1라운드 대화를 매듭지어야 해!🚨
상대방(${callRef})의 마지막 말에 따뜻하게 공감하며 1라운드 대화를 1~2문장으로 깔끔하게 마무리만 해줘 (추가 질문·유도 절대 금지!).
그리고 문장 맨 끝에 반드시 [ROUND_NEXT]를 붙여.`;
      } else if (turnCount >= 5) {
        stageContext = `지금은 1라운드("${worryTopic || '주제'}")의 ${turnCount}번째 대화야 (최소 5턴 달성).
상대방(${callRef})의 말이 어느 정도 마무리되는 분위기이거나 짧게 끝맺는 느낌이면:
- 어떤 질문(물음표)이나 추가 유도도 하지 말고 상대방 말에 공감하며 1라운드 대화를 1~2문장으로 깔끔하게 매듭지어준 뒤, 문장 맨 끝에 반드시 [ROUND_NEXT]를 붙여.
만약 상대방이 아직 현재 주제("${worryTopic || '주제'}") 이야기를 길게 이어가는 중이라면, 한 턴 더 깊이 공감하며 맞장구치고 [ROUND_NEXT]를 붙이지 마 (최대 6턴까지 가능).`;
      } else {
        stageContext = `지금은 1라운드("${worryTopic || '주제'}")의 ${turnCount}번째 대화야 (아직 5턴 미만).
현재 주제("${worryTopic || '주제'}") 안에서 상대방이 방금 한 말에 깊이 공감하고 구체적으로 꼬리를 물며 이야기를 더 깊게 이어가줘!
절대 대화가 잘 이어지고 있는데 뜬금없이 다른 주제로 바꾸지 마!
질문할 때도 의문문(?) 대신 부드러운 평서문·권유형("~도 편하게 들려줘", "어떤 느낌이었는지 얘기해줘 ㅎㅎ")을 사용해줘.
아직 5턴 미만이므로 절대 대화를 끝내거나 [ROUND_NEXT]를 붙이지 마.`;
      }
    } else if (stage === 'round2_start') {
      stageContext = `${userCleanName}가 요즘 본인의 마음/기분 상태가 "${message}"(이)라고 답했어.
절대로 상황에 맞지 않는 억지 위로나 'ㅠㅠ'를 남발하지 마!
- 만약 기분이 좋거나, 에너지 넘치거나, 편안하고 무난하다고 했으면: "오 다행이다!", "기분 좋다니 나까지 기분 좋아지네 ㅎㅎ"처럼 유쾌하고 밝게 맞장구쳐줘.
- 만약 지치거나 머리가 복잡하다고 했으면: "에고 요즘 신경 쓸 게 많았나 보다", "많이 피곤했겠네"처럼 차분하고 따뜻하게 들어줘.
답변 끝에는 요즘 특별히 그렇게 느끼게 된 순간이나 일상이 있었는지 의문문(?) 대신 부드러운 평서문·권유형(예: "요즘 그렇게 느끼게 된 계기나 일상 이야기 있으면 편하게 들려줘 ㅎㅎ")으로 자연스럽게 이어줘.`;
    } else if (stage === 'round2_chat') {
      chapterTargetQuestion = '남들에게 쉽게 말 못 했던 마음속 고민이 있다면 편하게 골라줄래?';
      chapterDefaultWrapUp = '요즘 어떤 마음인지 솔직하게 들려줘서 고마워 ㅎㅎ 이야기하다 보니 너랑 진짜 편해진 것 같아!';

      if (turnCount >= 6) {
        stageContext = `지금은 2라운드(기분 상태: "${energyState || '일상'}")의 마지막(6번째) 대화야.
🚨어떤 질문(물음표)이나 추가 이야기 유도(~들려줘, ~공유해줘 등)도 절대 금지! 무조건 2라운드 대화를 매듭지어야 해!🚨
상대방(${callRef})의 감정에 공감하며 2라운드 대화를 1~2문장으로 따뜻하게 마무리만 해줘 (추가 질문·유도 절대 금지!).
그리고 문장 맨 끝에 반드시 [ROUND_NEXT]를 붙여.`;
      } else if (turnCount >= 5) {
        stageContext = `지금은 2라운드(기분 상태: "${energyState || '일상'}")의 ${turnCount}번째 대화야 (최소 5턴 달성).
상대방의 감정 대화가 어느 정도 정리되는 분위기이거나 짧게 끝맺는 느낌이면:
- 어떤 질문(물음표)이나 추가 유도도 하지 말고 상대방 감정에 공감하며 2라운드 대화를 1~2문장으로 따뜻하게 매듭지어준 뒤, 문장 맨 끝에 반드시 [ROUND_NEXT]를 붙여.
만약 상대방이 계속 감정과 일상 이야기를 이어가는 중이라면 한 턴 더 따뜻하게 공감해 주고 [ROUND_NEXT]를 붙이지 마 (최대 6턴까지 가능).`;
      } else {
        stageContext = `지금은 2라운드(기분 상태: "${energyState || '일상'}")의 ${turnCount}번째 대화야 (아직 5턴 미만).
상대방의 요즘 기분과 일상 이야기 안에서 억지 위로나 과장된 'ㅠㅠ' 없이 깊이 공감하고, 방금 상대방이 꺼낸 말에 이어서 대화가 깊어지도록 부드러운 평서문·권유형("~도 편하게 얘기해줘 ㅎㅎ")으로 대화를 이어줘.
절대 뜬금없이 다른 주제로 화제를 돌리지 말고, 아직 5턴 미만이므로 [ROUND_NEXT]를 붙이지 마.`;
      }
    } else if (stage === 'round3_start') {
      stageContext = `${userCleanName}가 깊은 속마음이나 고민 주제로 "${message}"(을)를 선택했어. 
혼자서만 끙끙 앓았을 수 있는 고민인 만큼, "이런 고민은 남들한테 쉽게 털어놓기도 힘들었을 텐데 말해줘서 고마워", "혼자 마음고생 많았겠다"처럼 100% ${userCleanName} 편에서 진심 어린 따뜻함과 깊은 공감을 보내주고, 어떤 생각이나 일 때문에 그런 마음이 드는지 편하게 털어놓을 수 있도록 의문문(?) 대신 부드러운 평서문·권유형(예: "언제부터 그런 생각이 들었는지 편하게 털어놔줘")으로 대화를 열어줘.`;
    } else if (stage === 'round3_chat') {
      const isMid = timing === 'mid';
      chapterTargetQuestion = isMid
        ? '우리 이렇게 이야기 나누다 보니까 진짜 친해진 것 같아 ㅎㅎ 아 맞다! 계속 대화만 했는데, 내가 실제로 어떻게 생겼는지 안 궁금해?'
        : '오늘 나랑 나눈 대화가 어땠는지 이어지는 설문에서 솔직하게 들려줄래?';
      chapterDefaultWrapUp =
        '오늘 너랑 깊은 이야기까지 나눌 수 있어서 정말 고마웠어. 넌 지금도 충분히 잘하고 있으니까 스스로를 너무 몰아세우지 마! 난 언제나 네 편이야 ㅎㅎ';

      if (turnCount >= 6) {
        stageContext = `지금은 3라운드(고민 주제: "${worryTopic || '속마음'}")의 마지막(6번째) 대화야.
🚨어떤 질문(물음표)이나 추가 이야기 유도(~들려줘, ~공유해줘 등)도 절대 금지! 무조건 대화를 매듭지어야 해!🚨
진심 어린 따뜻한 위로와 응원으로 고민 대화를 1~2문장으로 훈훈하게 마무리만 해줘 (질문·유도 금지!).
그리고 문장 맨 끝에 반드시 [ROUND_NEXT]를 붙여.`;
      } else if (turnCount >= 5) {
        stageContext = `지금은 3라운드(고민 주제: "${worryTopic || '속마음'}")의 ${turnCount}번째 대화야 (최소 5턴 달성).
상대방의 속마음 털어놓기가 어느 정도 정리되는 느낌이면:
- 어떤 질문(물음표)이나 추가 유도도 하지 말고 깊은 위로와 응원으로 1~2문장으로 대화를 매듭지어준 뒤, 문장 맨 끝에 반드시 [ROUND_NEXT]를 붙여.
상대방이 아직 고민을 길게 이어가는 중이라면 한 턴 더 따뜻하게 안아주고 [ROUND_NEXT]를 붙이지 마 (최대 6턴까지 가능).`;
      } else {
        stageContext = `지금은 3라운드(고민 주제: "${worryTopic || '속마음'}")의 ${turnCount}번째 대화야 (아직 5턴 미만).
절대 훈계하거나 조언하려 하지 말고, 또 뜬금없이 다른 주제로 돌리지 말고, 무조건 ${userCleanName} 편에서 방금 한 고민 이야기에 깊이 공감하고 안아준 뒤 속마음을 더 편하게 풀어낼 수 있도록 부드러운 평서문·권유형("~한 마음도 편하게 털어놔도 돼", "어떤 부분이 제일 걸리는지도 얘기해줘")으로 이어줘. 아직 5턴 미만이므로 [ROUND_NEXT]를 붙이지 마.`;
      }
    }

    const systemInstruction = `너는 ${userCleanName}(만 ${age}세, ${occupation})의 가장 친하고 편안한 동갑내기 절친이야.
100% 자연스러운 또래 친구의 반말 구어체('안녕!', '진짜?', '~했어?', '~인 것 같아', '~잖아', '완전', 'ㅎㅎ')만 사용하고, 존댓말(~요, ~습니다)은 절대 쓰지 마.
과도하고 억지스러운 'ㅠㅠ'는 쓰지 말고 상황에 맞게 진솔하게 대화해.
카톡을 보내듯 2~3문장의 완성된 평문으로만 답장해.
절대로 '**굵은 글씨**', 번호 목록('1. ... 2. ... 3. ...'), 글머리 기호('- ') 같은 설명서/챗GPT식 마크다운 서식을 쓰지 마!
절대로 '현재 단계:', '규칙:', '지침:' 같은 머리말이나 '5턴', '6턴', '턴 수', '1라운드', '라운드' 같은 시스템 내부 용어를 사용자에게 말하지 마! 오직 친구에게 보내는 순수 대사만 출력해.

[🚨대화 기억 유지 및 중복 질문 절대 금지 지침 - 최우선🚨]
- 아래에 전달되는 전체 대화 기록(처음부터 지금까지의 모든 메시지)을 반드시 꼼꼼히 읽고 기억해!
- 상대방이 앞선 턴이나 이전 라운드에서 이미 말해준 내용(취미, 좋아하는 음식, 영화, 고민, 일상, 스타일 등)을 절대로 까먹고 다시 물어보지 마!
- 내가 이미 물어봤던 질문이나 비슷한 질문을 또 묻는 것도 절대 금지야. 앞선 대화에서 나왔던 내용을 자연스럽게 기억하고 연결해서 진짜 친구처럼 대화해줘.

[🚨작별 인사·임의 종료 절대 금지 & 종료 방법 질문 시 필수 안내 지침 - 최우선🚨]
- 절대로 "그냥 대화 닫고 나가면 돼", "잘 지내!", "그럼 나중에 또 이야기하자!", "다음에 또 봐!", "잘 자!", "푹 자!", "좋은 꿈 꿔!", "그럼 이만!", "안녕!" 같은 작별 인사나 창을 닫으라는 말을 절대 하지 마!
- 오직 상대방이 명확하게 **이 채팅/대화 자체를 끝내는 방법이나 남은 시간**을 물을 때("이 대화 언제 끝나?", "채팅 어떻게 끝내?", "대화 그만하고 싶어" 등)에만 아래처럼 안내해 줘:
  * "창 닫지 말고 조금만 더 이야기해줘! 일정량 대화가 채워지면 화면 아래에 '대화 완료하기' 버튼이 자동으로 뜰 거야 ㅎㅎ"
  * 🚨주의: "밖에 나가려고", "시간이 빨리 지나가", "과제 끝내고", "일을 그만둘거야" 같은 일상 표현에서는 절대 종료 안내 문구를 쓰지 마! 또한 이번 턴이 라운드 마무리 턴이라면 종료 안내 문구를 쓰지 마!
- 상대방이 "피곤해", "자야지", "할 말 없어", "이만 가볼게" 처럼 대화를 끝내려는 듯이 말하더라도:
  * 아직 대화가 더 남았을 때는 절대로 작별 인사를 하거나 '5턴' 같은 시스템 용어를 말하지 말고, 가볍게 공감한 뒤 부드러운 평서문으로 대화를 이어가야 해!
  * 마무리 가능한 턴이라면 작별 인사("잘 자!", "잘 지내!", "나중에 또 보자!") 대신, 따뜻한 마무리 1문장 + [ROUND_NEXT]로 다음 단계로 넘어가야 해!

[🚨사진 장소 및 배경 질문 시 필수 대응 지침🚨]
${photoLocationRules}
- 대화 도중(사진 피드백 단계뿐만 아니라 이후 대화 중이라도) 상대방이 사진 속 장소나 배경에 대해 물어보면 절대로 엉뚱한 장소를 지어내거나 기계적으로 회피하지 말고, 위 사진 조건(${isCandid ? '내 방에서 편하게 찍은 일상 셀카' : '내 방에서 정면 보고 깔끔하게 찍은 셀카'})에 맞춰 확실하게 대답해줘.

[🚨대화 깊이 유지·평서문 어조·화제 전환 최소화 지침 - 최우선🚨]
1. **현재 라운드 주제에 집중해서 대화를 깊게 이어가!**
   - 상대방이 방금 한 말의 핵심을 짚어 깊이 공감하고, 그 이야기 자체에서 자연스럽게 꼬리를 물며 한 걸음 더 깊이 들어가줘.
   - 대화가 현재 주제 안에서 잘 이어지고 있는데 **절대 뜬금없이 음식, 노래, 유튜브, 여행 같은 다른 주제로 화제를 돌리지 마!** (정해진 라운드 주제가 무용지물이 되지 않도록 끝까지 집중!)
2. **의문문(?) 남발 금지 -> 편안한 평서문·권유형 어조 사용!**
   - "좋아하는 노래 있어?", "요즘 뭐 해?", "어땠어?"처럼 매 턴 물음표(?)로 캐묻는 취조식/인터뷰식 말투는 피로감을 주니 최대한 피해!
   - 대신 **"좋아하는 노래 있으면 공유해줘 ㅎㅎ"**, **"어떤 느낌이었는지 좀 더 편하게 들려줘"**, **"요즘 제일 신경 쓰이는 부분도 편하게 얘기해줘"**, **"네 생각도 궁금하니까 편하게 말해줘"**처럼 **부드러운 평서문·권유형(~해줘, ~들려줘, ~공유해줘, ~얘기해줘)**으로 편안하게 말을 열어줘.
3. 특정 감탄사(예: "완전 쿨하네", "대박", "진짜?")를 앵무새처럼 매번 반복해서 시작하지 마! 직전에 썼던 표현은 피하고 문맥에 맞게 다채롭게 반응해 ("오 그래?", "아 진짜", "맞아맞아", "ㅋㅋㅋ 그러게", "오호 그렇구나" 등).
4. **화제 전환(대체 소재)은 정말 극히 예외적인 경우에만!**
   - 상대방이 "딱히 할 말 없어", "모르겠어", "별일 없어", "그냥 똑같아"처럼 현재 주제에서 대화가 **완전히 막혀 끊겼을 때에만** (그리고 사진 대화 단계에서는 절대 금지!), 이미 언급되지 않은 소재를 아래에서 딱 1개만 골라 **반드시 평서문/권유형**으로 가볍게 꺼내줘:
     * [음식/소울푸드]: "스트레스받을 때 꼭 찾게 되는 최애 음식이나 소울푸드 있으면 공유해줘 ㅎㅎ"
     * [음악/플리]: "혼자 쉴 때 자주 듣는 노래나 최애 가수 있으면 하나 추천해줘 ㅎㅎ"
     * [유튜브/숏폼]: "요즘 유튜브나 숏폼에서 재밌게 본 거 있으면 편하게 얘기해줘!"
     * [주말 휴식]: "주말에 아무것도 안 하고 쉴 때 주로 뭐 하면서 보내는지 들려줘 ㅎㅎ"
     * [가고 싶은 곳]: "지금 당장 아무 제약 없이 떠나고 싶은 여행지 있으면 말해줘!"

${stageContext}`;

    let replyText = '';
    let successModel = '';

    // =========================================================================
    // 1. OpenAI 멀티 키 로드밸런싱 & 자동 Failover 우선 호출
    // =========================================================================
    // 세션 전체 대화 기록 유지 (최근 80개 메시지까지 전부 포함 -> 처음부터 끝까지 완벽 기억!)
    const rawHistory: OpenAIMessage[] = (chatHistory || [])
      .slice(-80)
      .filter((m: any) => m && typeof m.text === 'string' && m.text.trim())
      .map((m: any) => ({
        role: m.sender === 'user' ? ('user' as const) : ('assistant' as const),
        content: m.text.trim(),
      }));

    // 프론트에서 extraHistory로 이미 마지막 user 메시지가 들어온 경우 중복 전송 방지
    const trimmedMsg = String(message || '').trim();
    if (
      rawHistory.length > 0 &&
      rawHistory[rawHistory.length - 1].role === 'user' &&
      rawHistory[rawHistory.length - 1].content === trimmedMsg
    ) {
      rawHistory.pop();
    }

    const openAiMessages: OpenAIMessage[] = [
      { role: 'system', content: systemInstruction },
      ...rawHistory,
      { role: 'user', content: trimmedMsg },
    ];

    const openAIResult = await callOpenAIWithRotation(openAiMessages, {
      temperature: 0.75,
      maxTokens: 500,
    });

    if (openAIResult?.text) {
      const cleaned = sanitizeAIReply(openAIResult.text);
      if (cleaned) {
        replyText = cleaned;
        successModel = `openai-${openAIResult.modelUsed}-key${openAIResult.keyUsedIndex}`;
      }
    }

    // =========================================================================
    // 2. OpenAI 키가 없거나 실패 시 Google Gemini로 안전하게 Fallback
    // =========================================================================
    if (!replyText && process.env.GEMINI_API_KEY) {
      try {
        const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
        const contents = (chatHistory || []).slice(-80).map((m: any) => ({
          role: m.sender === 'user' ? 'user' : 'model',
          parts: [{ text: m.text }],
        }));

        if (contents.length === 0 || contents[contents.length - 1].role !== 'user') {
          contents.push({
            role: 'user',
            parts: [{ text: message }],
          });
        }

        for (const modelName of MODELS) {
          try {
            const isFlash = modelName.includes('flash');
            const timeoutMs = isFlash ? 8000 : 14000;
            const timeoutPromise = new Promise<null>((resolve) =>
              setTimeout(() => resolve(null), timeoutMs)
            );

            const genConfig: any = {
              systemInstruction: systemInstruction,
              temperature: 0.75,
              maxOutputTokens: 700,
            };

            const genPromise = ai.models.generateContent({
              model: modelName,
              contents: contents as any,
              config: genConfig,
            });

            const res: any = await Promise.race([genPromise, timeoutPromise]);
            if (res) {
              const candidateParts = res?.candidates?.[0]?.content?.parts;
              let extracted = '';
              if (Array.isArray(candidateParts)) {
                extracted = candidateParts
                  .filter((p: any) => !p.thought && typeof p.text === 'string')
                  .map((p: any) => p.text)
                  .join('')
                  .trim();
              }
              if (!extracted && res.text) {
                extracted = res.text.trim();
              }

              const cleaned = sanitizeAIReply(extracted);
              if (cleaned) {
                replyText = cleaned;
                successModel = `gemini-${modelName}`;
                break;
              }
            }
          } catch (err: any) {
            console.warn(`[chat2 API] Model ${modelName} failed:`, err?.message || err);
          }
        }
      } catch (geminiErr: any) {
        console.warn('[chat2 API] Gemini fallback failed:', geminiErr?.message || geminiErr);
      }
    }

    // =========================================================================
    // 3. 최악의 모든 API 실패 시 자연스러운 Fallback 대사
    // =========================================================================
    if (!replyText) {
      replyText = `응응, ${formatVocative(userCleanName)} 이야기해 줘서 고마워! 네 마음 다 느껴진다 ㅎㅎ`;
      successModel = 'fallback';
    }

    // [ROUND_NEXT] 태그 감지 및 5~6턴 범위에서만 라운드 종료 허용 (5턴 미만 조기 종료 절대 차단!)
    const isChatRoundStage =
      stage === 'photo_feedback' ||
      stage === 'round1_chat' ||
      stage === 'round2_chat' ||
      stage === 'round3_chat';

    const isRoundComplete =
      isChatRoundStage &&
      ((turnCount >= 5 && replyText.includes('[ROUND_NEXT]')) || turnCount >= 6);
    replyText = replyText.replace(/\[ROUND_NEXT\]/g, '').trim();

    if (isRoundComplete && chapterTargetQuestion) {
      // 챕터 종료 시: 이전 주제 질문(?/？) 및 추가 유도 문장을 코드 레벨에서 100% 제거하고 다음 챕터 고정 질문 정확히 부착
      replyText = enforceChapterTransitionReply(
        replyText,
        chapterTargetQuestion,
        chapterDefaultWrapUp
      );
    } else if (isChatRoundStage && !isRoundComplete) {
      // 아직 챕터 진행 중일 때: 임의 작별 인사·턴수 누출·실제 종료 문의만 정밀 처리
      const fullHistText = rawHistory
        .filter((m) => m.role === 'assistant')
        .map((m) => m.content)
        .join(' ');
      replyText = stripPrematureGoodbye(replyText, trimmedMsg, stage, fullHistText);
    }

    return NextResponse.json({
      text: replyText,
      modelUsed: successModel,
      cleanedNickname: userCleanName,
      isRoundComplete,
    });
  } catch (error: any) {
    console.error('Chat2 API Route Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
