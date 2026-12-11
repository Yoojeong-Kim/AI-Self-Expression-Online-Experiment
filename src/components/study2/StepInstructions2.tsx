'use client';

import React from 'react';
import { ArrowRight } from 'lucide-react';

interface StepInstructions2Props {
  onStart: () => void;
}

export const StepInstructions2: React.FC<StepInstructions2Props> = ({ onStart }) => {
  return (
    <div className="w-full max-w-md mx-auto py-6 sm:py-12 px-4 animate-in fade-in duration-300">
      <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-xs border border-neutral-200/90 text-[#0d0d0d] space-y-6">
        {/* Header */}
        <div className="text-center space-y-1.5">
          <h2 className="text-xl sm:text-2xl font-extrabold text-[#0d0d0d] tracking-tight">
            대화 진행 안내
          </h2>
          <p className="text-xs sm:text-sm text-neutral-500 font-medium">
            지금부터 AI 친구와의 1:1 대화가 시작됩니다.
          </p>
        </div>

        {/* 1, 2, 3 Rules List */}
        <div className="space-y-3">
          {/* Rule 1 */}
          <div className="p-4 rounded-2xl bg-[#f9f9f9] border border-neutral-200/80 flex items-start gap-3.5">
            <div className="w-7 h-7 rounded-full bg-[#0d0d0d] text-white flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">
              1
            </div>
            <div className="space-y-0.5">
              <h4 className="text-xs sm:text-sm font-bold text-[#0d0d0d]">
                편안한 반말 대화
              </h4>
              <p className="text-xs sm:text-[13px] text-neutral-600 leading-relaxed">
                동갑내기 또래 친구와 카톡하듯 편하고 자연스럽게 반말로 대화해 주세요.
              </p>
            </div>
          </div>

          {/* Rule 2 */}
          <div className="p-4 rounded-2xl bg-[#f9f9f9] border border-neutral-200/80 flex items-start gap-3.5">
            <div className="w-7 h-7 rounded-full bg-[#0d0d0d] text-white flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">
              2
            </div>
            <div className="space-y-0.5">
              <h4 className="text-xs sm:text-sm font-bold text-[#0d0d0d]">
                성실하고 충분한 문장형 대화
              </h4>
              <p className="text-xs sm:text-[13px] text-neutral-600 leading-relaxed">
                단답형(&quot;응&quot;, &quot;그냥&quot; 등)보다는 본인의 생각이나 일상을{' '}
                <strong className="font-semibold text-[#0d0d0d]">
                  가능한 한 문장 형태로 솔직하고 충분히
                </strong>{' '}
                풀어내며 성실하게 대화해 주세요.
              </p>
            </div>
          </div>

          {/* Rule 3 */}
          <div className="p-4 rounded-2xl bg-[#f9f9f9] border border-neutral-200/80 flex items-start gap-3.5">
            <div className="w-7 h-7 rounded-full bg-[#0d0d0d] text-white flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">
              3
            </div>
            <div className="space-y-0.5">
              <h4 className="text-xs sm:text-sm font-bold text-[#0d0d0d]">
                대화 후 엠브레인 설문 완료
              </h4>
              <p className="text-xs sm:text-[13px] text-neutral-600 leading-relaxed">
                대화가 끝나면 엠브레인 페이지로 돌아가 이어지는 설문을 완료해 주세요.
              </p>
            </div>
          </div>
        </div>

        {/* Start Button */}
        <button
          type="button"
          onClick={onStart}
          className="w-full py-3.5 px-6 rounded-2xl bg-[#0d0d0d] hover:bg-neutral-800 text-white font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer shadow-xs"
        >
          <span>AI와 대화 시작하기</span>
          <ArrowRight className="w-4 h-4 stroke-[2.5]" />
        </button>
      </div>
    </div>
  );
};
