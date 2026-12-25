import { Lock } from "lucide-react";
import { stateSignUp } from "@states/stateAuth";

export default function SignupStp3() {
  const { setStep } = stateSignUp();

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Daily Lock Method</h2>
        <p className="text-xs text-muted-foreground mt-1">
          How would you like to unlock Marble when opening the app?
        </p>
      </div>

      <div className="space-y-3">
        <button
          type="button"
          onClick={() => setStep(4)}
          className="w-full flex items-start gap-3 p-4 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 transition-all text-left"
        >
          <Lock className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" />
          <div>
            <h4 className="text-xs font-bold text-foreground">
              Daily Passphrase
            </h4>
            <p className="text-[11px] text-muted-foreground mt-1">
              Prompts for a custom PIN or passphrase every time you open Marble.
            </p>
          </div>
        </button>
      </div>
    </div>
  );
}
