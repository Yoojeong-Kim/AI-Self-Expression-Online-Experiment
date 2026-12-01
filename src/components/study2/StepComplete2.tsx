'use client';

import React, { useEffect } from 'react';
import { ExperimentData } from '@/types/experiment';
import { CheckCircle2, AlertTriangle, ExternalLink } from 'lucide-react';
import confetti from 'canvas-confetti';

interface StepComplete2Props {
  experimentData: ExperimentData;
  returnUrl?: string;
}

export const StepComplete2: React.FC<StepComplete2Props> = ({
  experimentData,
  returnUrl,
}) => {
  const panelId = experimentData?.participant?.id || '';

  useEffect(() => {
    try {
      confetti({ particleCount: 70, spread: 60, origin: { y: 0.6 } });
    } catch {
      // ignore confetti errors
    }
  }, []);

  // 외부 리턴 URL이 쿼리 파라미터(?return_url=...)로 넘어온 경우에만 링크 연결
  const trimmedReturnUrl = (returnUrl || '').trim();
  const hasReturnUrl =
    trimmedReturnUrl.startsWith('http://') ||
    trimmedReturnUrl.startsWith('https://');

  return (
    <div className="w-full max-w-md mx-auto py-8 sm:py-14 px-4 animate-in fade-in duration-300">
      <div className="bg-white rounded-3xl border border-neutral-200/90 shadow-xs p-6 sm:p-8 text-center space-y-6 text-[#0d0d0d]">
        {/* Check Icon & Header */}
        <div className="flex flex-col items-center space-y-3">
          <div className="w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8 text-emerald-600" />
          </div>
          <div className="space-y-1">
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0d0d0d]">
              AI와의 대화가 완료되었습니다!
            </h2>
            <p className="text-xs sm:text-sm text-neutral-500 font-medium">
              대화 내용은 안전하게 저장되었습니다.
            </p>
          </div>
        </div>

        {/* Emphasized Return-to-Embrain Notice */}
        <div className="p-5 rounded-2xl bg-rose-50 border-2 border-rose-300 text-rose-950 space-y-2.5 text-left sm:text-center shadow-2xs">
          <div className="flex items-center sm:justify-center gap-2 text-rose-700 font-extrabold text-sm sm:text-base">
            <AlertTriangle className="w-5 h-5 flex-shrink-0" />
            <span>엠브레인 설문을 반드시 완료해 주세요!</span>
          </div>
          <p className="text-xs sm:text-[13px] text-rose-900/90 leading-relaxed font-medium">
            아직 참여가 완전히 끝난 것이 아닙니다.
            <br />
            <strong className="font-bold underline decoration-rose-400 underline-offset-2">
              기존 엠브레인 링크(설문 창)로 돌아가 남은 설문을 반드시 완료
            </strong>
            해 주셔야 최종 참여 및 적립금 지급이 인정됩니다.
          </p>
        </div>

        {/* Return Link Button (when return_url param is provided) OR Tab Switch Guide */}
        {hasReturnUrl ? (
          <div className="space-y-2 pt-1">
            <a
              href={trimmedReturnUrl}
              className="w-full py-3.5 px-5 rounded-2xl bg-[#0d0d0d] hover:bg-neutral-800 text-white font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <span>엠브레인 설문 페이지로 돌아가기</span>
              <ExternalLink className="w-4 h-4" />
            </a>
            <p className="text-[11px] text-neutral-400">
              ※ 위 버튼을 누르거나 기존에 열려 있던 엠브레인 설문 창으로 돌아가 주세요.
            </p>
          </div>
        ) : (
          <div className="p-4 rounded-2xl bg-[#f9f9f9] border border-neutral-200/80 text-xs text-neutral-600 leading-relaxed space-y-1">
            <p className="font-bold text-[#0d0d0d]">
              다음 단계 안내
            </p>
            <p>
              현재 대화 창을 닫으시거나, 브라우저에서 기존에 열려 있던{' '}
              <strong className="text-[#0d0d0d]">엠브레인 설문 탭</strong>으로 돌아가 설문을 계속 진행해 주세요.
            </p>
            {panelId && (
              <p className="text-[11px] text-neutral-400 pt-1">
                참여 코드: {panelId}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
