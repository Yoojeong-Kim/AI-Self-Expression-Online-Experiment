'use client';

import React, { useEffect, useState } from 'react';
import { ExperimentData } from '@/types/experiment';
import { CheckCircle2, ArrowRight, Loader2 } from 'lucide-react';
import confetti from 'canvas-confetti';

interface StepComplete2Props {
  experimentData: ExperimentData;
  returnUrl?: string;
}

const EMBRAIN_SURVEY_BASE_URL = 'https://survey.panel.co.kr/2026/157014/m10.asp?no=';

export const StepComplete2: React.FC<StepComplete2Props> = ({
  experimentData,
  returnUrl,
}) => {
  const panelId = experimentData?.participant?.id || '';
  const trimmedReturnUrl = (returnUrl || '').trim();
  const hasCustomReturnUrl =
    trimmedReturnUrl.startsWith('http://') ||
    trimmedReturnUrl.startsWith('https://');

  const targetRedirectUrl = hasCustomReturnUrl
    ? trimmedReturnUrl
    : `${EMBRAIN_SURVEY_BASE_URL}${encodeURIComponent(panelId)}`;

  const [countdown, setCountdown] = useState<number>(3);

  useEffect(() => {
    try {
      confetti({ particleCount: 55, spread: 55, origin: { y: 0.6 } });
    } catch {
      // ignore confetti errors
    }

    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          window.location.href = targetRedirectUrl;
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [targetRedirectUrl]);

  return (
    <div className="w-full max-w-sm mx-auto py-12 px-4 animate-in fade-in duration-300">
      <div className="bg-white rounded-3xl border border-neutral-200/90 shadow-xs p-7 sm:p-8 text-center space-y-5 text-[#0d0d0d]">
        <div className="w-12 h-12 rounded-full bg-neutral-100 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-6 h-6 text-[#0d0d0d]" />
        </div>

        <div className="space-y-1">
          <h2 className="text-lg sm:text-xl font-extrabold tracking-tight">
            대화가 완료되었습니다.
          </h2>
          <p className="text-xs sm:text-sm text-neutral-500">
            대화 내용이 안전하게 저장되었습니다.
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-[#f7f7f7] border border-neutral-200 space-y-2">
          <p className="text-xs sm:text-sm font-bold text-[#0d0d0d]">
            이어지는 설문을 위해 엠브레인 페이지로 이동합니다.
          </p>
          <div className="flex items-center justify-center gap-1.5 text-xs text-neutral-600">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-neutral-500" />
            <span>
              {countdown > 0
                ? `${countdown}초 후 자동으로 이동합니다...`
                : '엠브레인 설문 페이지로 이동 중...'}
            </span>
          </div>
        </div>

        <div className="space-y-1.5">
          <a
            href={targetRedirectUrl}
            className="w-full py-3 px-5 rounded-2xl bg-[#0d0d0d] hover:bg-neutral-800 text-white font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>엠브레인 설문으로 바로 이동하기</span>
            <ArrowRight className="w-4 h-4" />
          </a>
          <p className="text-[11px] text-neutral-400">
            자동으로 이동하지 않으면 위 버튼을 눌러주세요.
          </p>
        </div>
      </div>
    </div>
  );
};
