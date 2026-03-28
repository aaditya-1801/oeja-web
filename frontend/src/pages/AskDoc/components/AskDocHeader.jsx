import { ArrowLeft, MessageCircle } from 'lucide-react';
import { STEP_LABELS, TOTAL_STEPS } from '../askdoc.constants';

const AskDocHeader = ({ currentStep, onBack }) => (
  <header className="bg-slate-900 px-5 sm:px-8 py-6 text-white">
    <div className="flex items-start justify-between gap-4">
      <div>
        <p className="inline-flex items-center gap-2 text-xs font-bold tracking-wider uppercase text-cyan-300">
          <MessageCircle className="w-4 h-4" /> AskDoc Instant Consultation
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold mt-2">Step {currentStep} of {TOTAL_STEPS}</h1>
        <p className="text-slate-300 mt-1">{STEP_LABELS[currentStep - 1]}</p>
      </div>
      {currentStep > 1 ? (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 rounded-lg border border-white/20 px-3 py-1.5 text-sm font-bold text-white hover:bg-white/10"
        >
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
      ) : null}
    </div>

    <div className="grid grid-cols-5 gap-2 mt-4">
      {STEP_LABELS.map((label, index) => {
        const stepNumber = index + 1;
        const isDone = currentStep > stepNumber;
        const isActive = currentStep === stepNumber;

        return (
          <div key={label} className="space-y-1">
            <div className={`h-2 rounded-full ${isDone || isActive ? 'bg-cyan-400' : 'bg-white/20'}`} />
            <p className="text-[10px] text-slate-300 hidden sm:block truncate">{label}</p>
          </div>
        );
      })}
    </div>
  </header>
);

export default AskDocHeader;
