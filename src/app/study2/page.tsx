'use client';

import React, { useState, useEffect } from 'react';
import { StepInstructions2 } from '@/components/study2/StepInstructions2';
import { StepChat2 } from '@/components/study2/StepChat2';
import { StepComplete2 } from '@/components/study2/StepComplete2';
import { Language, ParticipantInfo, ChatMessage, ExperimentData, ImageType, DisclosureTiming } from '@/types/experiment';

type Study2Step = 'instructions' | 'chat' | 'complete';

// 8가지 조건 분기 정의 (번호 1~8, 조건명: posed/candid x pre/mid x female/male)
const CONDITION_MAP: Array<{
  num: number;
  name: string;
  imageType: ImageType;
  timing: DisclosureTiming;
  gender: 'female' | 'male';
}> = [
  { num: 1, name: 'posed_pre_female', imageType: 'A', timing: 'pre', gender: 'female' },
  { num: 2, name: 'posed_pre_male', imageType: 'A', timing: 'pre', gender: 'male' },
  { num: 3, name: 'posed_mid_female', imageType: 'A', timing: 'mid', gender: 'female' },
  { num: 4, name: 'posed_mid_male', imageType: 'A', timing: 'mid', gender: 'male' },
  { num: 5, name: 'candid_pre_female', imageType: 'B', timing: 'pre', gender: 'female' },
  { num: 6, name: 'candid_pre_male', imageType: 'B', timing: 'pre', gender: 'male' },
  { num: 7, name: 'candid_mid_female', imageType: 'B', timing: 'mid', gender: 'female' },
  { num: 8, name: 'candid_mid_male', imageType: 'B', timing: 'mid', gender: 'male' },
];

function parseStudy2Condition(condParam: string, genderParam: string) {
  const rawC = (condParam || '').trim();
  const g = (genderParam || '').trim().toLowerCase();

  // 0. 숫자 1~8로 직접 들어온 경우
  if (/^[1-8]$/.test(rawC)) {
    const found = CONDITION_MAP[parseInt(rawC, 10) - 1];
    return {
      imageType: found.imageType,
      timing: found.timing,
      gender: found.gender,
      conditionNum: found.num,
      conditionName: found.name,
    };
  }

  // 아무 파라미터도 없을 때 8개 중 랜덤 배정
  if (!rawC && !g) {
    const picked = CONDITION_MAP[Math.floor(Math.random() * CONDITION_MAP.length)];
    return {
      imageType: picked.imageType,
      timing: picked.timing,
      gender: picked.gender,
      conditionNum: picked.num,
      conditionName: picked.name,
    };
  }

  const lowerC = rawC.toLowerCase();

  // 1. 자극물 이미지 타입 (A: posed vs B: candid)
  const imageType: ImageType =
    lowerC.includes('candid') || rawC.toUpperCase().startsWith('B') || lowerC.includes('_b')
      ? 'B'
      : 'A';

  // 2. 사진 노출 시점 (pre vs mid)
  const timing: DisclosureTiming = lowerC.includes('pre') ? 'pre' : 'mid';

  // 3. 성별 (female vs male)
  let gender: 'female' | 'male' = 'female';
  const combined = (rawC + '_' + g).toLowerCase();

  if (g === 'male' || g === 'm' || g === '남' || g === '남성') {
    gender = 'male';
  } else if (g === 'female' || g === 'f' || g === '여' || g === '여성') {
    gender = 'female';
  } else if (combined.includes('female') || combined.includes('여') || combined.endsWith('_f')) {
    gender = 'female';
  } else if (combined.includes('male') || combined.includes('남') || combined.endsWith('_m')) {
    gender = 'male';
  } else {
    gender = Math.random() < 0.5 ? 'female' : 'male';
  }

  const matched =
    CONDITION_MAP.find(
      (item) =>
        item.imageType === imageType &&
        item.timing === timing &&
        item.gender === gender
    ) || CONDITION_MAP[0];

  return {
    imageType: matched.imageType,
    timing: matched.timing,
    gender: matched.gender,
    conditionNum: matched.num,
    conditionName: matched.name,
  };
}

export default function Study2Page() {
  const [mounted, setMounted] = useState<boolean>(false);
  const [language] = useState<Language>('ko');
  // 사전 안내 -> 대화 -> 종료 안내 (엠브레인 복귀 안내)
  const [currentStep, setCurrentStep] = useState<Study2Step>('instructions');

  const [participant, setParticipant] = useState<ParticipantInfo | null>(null);
  const [completedExperimentData, setCompletedExperimentData] = useState<ExperimentData | null>(null);
  const [returnUrl, setReturnUrl] = useState<string>('');

  // Custom demographics for Study 2
  const [userAge, setUserAge] = useState<number>(21);
  const [userOccupation, setUserOccupation] = useState<string>('대학(원)생');

  const participantRef = React.useRef<ParticipantInfo | null>(null);
  const conditionNumRef = React.useRef<number>(1);
  const conditionNameRef = React.useRef<string>('posed_pre_female');
  const startedAtRef = React.useRef<string>('');

  useEffect(() => {
    setMounted(true);
    const now = new Date().toISOString();
    startedAtRef.current = now;

    const urlParams = new URLSearchParams(window.location.search);
    const condParam = (urlParams.get('cond') || urlParams.get('c') || '').trim();
    const pidParam = (urlParams.get('pid') || urlParams.get('id') || urlParams.get('panel_id') || '').trim();
    const genderParam = (urlParams.get('gender') || urlParams.get('g') || '').trim();
    const returnUrlParam = (urlParams.get('return_url') || urlParams.get('returnUrl') || urlParams.get('redirect') || '').trim();

    if (returnUrlParam) {
      setReturnUrl(returnUrlParam);
    }

    const parsed = parseStudy2Condition(condParam, genderParam);
    const randomId = pidParam || ('S2_' + Math.random().toString(36).substring(2, 8).toUpperCase());

    conditionNumRef.current = parsed.conditionNum;
    conditionNameRef.current = parsed.conditionName;

    const pInfo: ParticipantInfo = {
      id: randomId,
      imageType: parsed.imageType,
      timing: parsed.timing,
      condition: parsed.conditionName as any,
      group: parsed.imageType,
      gender: parsed.gender,
      birthYear: '',
      occupation: '',
      consentedAt: now,
    };

    setParticipant(pInfo);
    participantRef.current = pInfo;
  }, []);

  // 대화 완료 시 즉시 채팅 로그를 구글 스프레드시트에 저장하고 종료 안내 화면으로 이동
  const handleChatFinish = async (
    totalSeconds: number,
    messages: ChatMessage[],
    updatedInfo?: { gender: string; age: number; occupation: string }
  ) => {
    let finalParticipant = participantRef.current;

    if (updatedInfo && finalParticipant) {
      setUserAge(updatedInfo.age);
      setUserOccupation(updatedInfo.occupation);

      finalParticipant = {
        ...finalParticipant,
        gender: updatedInfo.gender || finalParticipant.gender,
        birthYear: String(new Date().getFullYear() - updatedInfo.age),
        occupation: updatedInfo.occupation,
      };
      setParticipant(finalParticipant);
      participantRef.current = finalParticipant;
    }

    if (!finalParticipant) return;

    const experimentData: ExperimentData & {
      conditionNum: number;
      conditionName: string;
    } = {
      participant: finalParticipant,
      conditionNum: conditionNumRef.current,
      conditionName: conditionNameRef.current,
      language,
      totalChatSeconds: totalSeconds,
      chatMessages: messages,
      surveyResponses: {},
      startedAt: startedAtRef.current,
      submittedAt: new Date().toISOString(),
    };

    setCompletedExperimentData(experimentData);

    try {
      await fetch('/api/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(experimentData),
      });
    } catch (e) {
      console.error('Submit API error:', e);
    }

    setCurrentStep('complete');
  };

  if (!mounted || !participant) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-[#0d0d0d] border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-semibold text-neutral-500">화면을 준비하고 있습니다...</p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={
        currentStep === 'chat'
          ? 'h-dvh overflow-hidden bg-[#f4f4f4] flex flex-col items-center justify-center sm:p-4 font-sans text-[#0d0d0d]'
          : 'min-h-screen bg-[#f9f9f9] flex flex-col font-sans text-[#0d0d0d]'
      }
    >
      <main className={currentStep === 'chat' ? 'w-full h-full flex items-center justify-center' : 'flex-1 flex items-center justify-center py-6 sm:py-10'}>
        {/* Step 1: 사전 안내 */}
        {currentStep === 'instructions' && (
          <StepInstructions2 onStart={() => setCurrentStep('chat')} />
        )}

        {/* Step 2: AI 채팅 */}
        {currentStep === 'chat' && (
          <StepChat2
            language={language}
            gender={participant.gender}
            imageType={participant.imageType}
            timing={participant.timing}
            userAge={userAge}
            userOccupation={userOccupation}
            onFinishChat={handleChatFinish}
          />
        )}

        {/* Step 3: 종료 안내 (엠브레인 설문 복귀 안내) */}
        {currentStep === 'complete' && completedExperimentData && (
          <StepComplete2
            experimentData={completedExperimentData}
            returnUrl={returnUrl}
          />
        )}
      </main>
    </div>
  );
}
