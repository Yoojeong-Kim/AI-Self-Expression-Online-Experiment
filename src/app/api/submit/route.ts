import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const DEFAULT_SHEETS_URL = 'https://script.google.com/macros/s/AKfycbxqJ_y0JpReoIAJBTbnS7CoxHoh3ZAmoj1F82GA2Qxf4U3zwLQWLZFGNA4yKUMGLLzGjA/exec';

const CONDITION_ORDER = [
  'posed_pre_female',
  'posed_pre_male',
  'posed_mid_female',
  'posed_mid_male',
  'candid_pre_female',
  'candid_pre_male',
  'candid_mid_female',
  'candid_mid_male',
];

function resolveConditionMeta(experimentData: any): { conditionNum: number; conditionName: string } {
  const p = experimentData.participant || {};

  // 1. Explicit conditionName / conditionNum if already valid
  const rawName = String(experimentData.conditionName || p.condition || '').trim().toLowerCase();
  const normalizedName = rawName
    .replace(/^a_/, 'posed_')
    .replace(/^b_/, 'candid_');

  const exactIdx = CONDITION_ORDER.indexOf(normalizedName);
  if (exactIdx !== -1) {
    return { conditionNum: exactIdx + 1, conditionName: CONDITION_ORDER[exactIdx] };
  }

  // 2. Derive from imageType, timing, gender
  const style =
    String(p.imageType || p.group || '').toUpperCase() === 'B' || rawName.includes('candid')
      ? 'candid'
      : 'posed';
  const timing = String(p.timing || '').toLowerCase() === 'pre' || rawName.includes('pre') ? 'pre' : 'mid';
  const rawGender = String(p.gender || '').toLowerCase();
  const gender =
    rawName.includes('female')
      ? 'female'
      : rawName.includes('male')
      ? 'male'
      : rawGender === 'male' || rawGender === '남성' || rawGender.startsWith('남')
      ? 'male'
      : 'female';

  const derivedName = `${style}_${timing}_${gender}`;
  const derivedIdx = CONDITION_ORDER.indexOf(derivedName);
  return {
    conditionNum: derivedIdx !== -1 ? derivedIdx + 1 : 1,
    conditionName: derivedIdx !== -1 ? CONDITION_ORDER[derivedIdx] : derivedName,
  };
}

function getChoiceTag(msgId: string): string {
  const id = String(msgId || '');
  if (id.startsWith('u-ask-photo-')) return ' [사진요청 선택]';
  if (id.startsWith('u-gender-')) return ' [성별 선택]';
  if (id.startsWith('u-age-')) return ' [나이 입력]';
  if (id.startsWith('u-nick-')) return ' [호칭 입력]';
  if (id.startsWith('u-occ-')) return ' [직업 선택]';
  if (id.startsWith('u-topic-')) return ' [1R 주제 선택]';
  if (id.startsWith('u-mood-')) return ' [2R 기분 선택]';
  if (id.startsWith('u-worry-')) return ' [3R 고민 선택]';
  return '';
}

function formatKstTimestamp(date = new Date()): string {
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const mo = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kst.getUTCDate()).padStart(2, '0');
  const h = String(kst.getUTCHours()).padStart(2, '0');
  const mi = String(kst.getUTCMinutes()).padStart(2, '0');
  const s = String(kst.getUTCSeconds()).padStart(2, '0');
  return `${y}-${mo}-${d} ${h}:${mi}:${s}`;
}

export async function POST(req: NextRequest) {
  try {
    const experimentData = await req.json();
    // Allow STUDY2_SHEETS_WEBAPP_URL override without touching stale legacy env vars
    const googleAppsScriptUrl =
      (process.env.STUDY2_SHEETS_WEBAPP_URL || '').trim() || DEFAULT_SHEETS_URL;

    // 1. Local JSON backup
    try {
      const backupDir = path.join(process.cwd(), 'data_backups');
      if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
      const filename = `sub_${experimentData.participant?.id || 'unknown'}_${Date.now()}.json`;
      fs.writeFileSync(path.join(backupDir, filename), JSON.stringify(experimentData, null, 2), 'utf-8');
    } catch (fsErr) {
      console.warn('Backup error:', fsErr);
    }

    // 2. Format payload for Google Spreadsheet (Study 2: condition_num, condition_name, KST timestamp, pid, chat log with clicked options)
    const p = experimentData.participant || {};
    const msgs = experimentData.chatMessages || [];
    const { conditionNum, conditionName } = resolveConditionMeta(experimentData);

    const formattedChatLog = msgs
      .map((m: any) => {
        const role =
          m.sender === 'user'
            ? `참가자(USER)${getChoiceTag(m.id)}`
            : m.sender === 'ai'
            ? '챗봇(AI)'
            : '시스템(안내)';
        const cleanText = String(m.text || '').replace('(사진_노출됨)', '').trim();
        return `[${m.timestamp || ''}] ${role}: ${cleanText}${m.imageUrl ? ' (사진_노출됨)' : ''}`;
      })
      .join('\n');

    const sheetPayload = {
      timestamp: formatKstTimestamp(new Date()),
      participantId: p.id || '',
      condition_num: conditionNum,
      condition_name: conditionName,
      total_chat_seconds: experimentData.totalChatSeconds || 0,
      chat_message_count: msgs.length,
      full_chat_log: formattedChatLog,
    };

    let sheetsSuccess = false;
    let sheetsMessage = 'Saved locally';

    if (googleAppsScriptUrl && googleAppsScriptUrl.startsWith('https://script.google.com/')) {
      try {
        const response = await fetch(googleAppsScriptUrl, {
          method: 'POST',
          redirect: 'follow',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(sheetPayload),
        });
        if (response.ok) {
          sheetsSuccess = true;
          sheetsMessage = 'Synced to Google Sheet';
        }
      } catch (fetchErr: any) {
        console.warn('Sheets fetch error:', fetchErr);
        sheetsMessage = `Sheet sync error: ${fetchErr.message}`;
      }
    }

    return NextResponse.json({
      success: true,
      sheetsSynced: sheetsSuccess,
      message: sheetsMessage,
      participantId: p.id,
      conditionNum,
      conditionName,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
