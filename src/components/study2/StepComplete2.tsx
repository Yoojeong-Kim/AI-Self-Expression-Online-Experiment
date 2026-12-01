'use client';

import React, { useEffect } from 'react';
import { ExperimentData } from '@/types/experiment';
import { CheckCircle2, ExternalLink } from 'lucide-react';
import confetti from 'canvas-confetti';

interface StepComplete2Props {
  experimentData: ExperimentData;
  returnUrl?: string;
}

export const StepComplete2: React.FC<StepComplete2Props> = ({
  returnUrl,
}) => {
  useEffect(() => {
    try {
      confetti({ particleCount: 55, spread: 55, origin: { y: 0.6 } });
    } catch {
      // ignore confetti errors
    }
  }, []);

  const trimmedReturnUrl = (returnUrl || '').trim();
  const hasReturnUrl =
    trimmedReturnUrl.startsWith('http://') ||
    trimmedReturnUrl.startsWith('https://');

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

        <div className="p-4 rounded-2xl bg-[#f7f7f7] border border-neutral-200 space-y-1.5">
          <p className="text-xs sm:text-sm font-bold text-[#0d0d0d]">
            엠브레인 창으로 돌아가 설문을 완료해 주세요.
          </p>
          <p className="text-xs text-neutral-600 leading-relaxed">
            기존에 열려 있던 엠브레인 설문 탭에서 남은 응답까지 마치셔야 최종 참여가 인정됩니다.
          </p>
        </div>

        {hasReturnUrl && (
          <a
            href={trimmedReturnUrl}
            className="w-full py-3 px-5 rounded-2xl bg-[#0d0d0d] hover:bg-neutral-800 text-white font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>엠브레인 설문으로 돌아가기</span>
            <ExternalLink className="w-4 h-4" />
          </a>
        )}
      </div>
    </div>
  );
};
