import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { AlertTriangle, ShieldAlert, X } from "lucide-react";

interface EmergencyOverrideProps {
  onOverride: (action: 'lockdown' | 'open-all' | 'clear-override') => void;
}

const ADMIN_CODE = "9999";

const EmergencyOverride = ({ onOverride }: EmergencyOverrideProps) => {
  const [showModal, setShowModal] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);

  const handleSubmitCode = () => {
    if (code === ADMIN_CODE) {
      setAuthenticated(true);
      setError(false);
    } else {
      setError(true);
      setCode("");
    }
  };

  const handleOverride = (action: 'lockdown' | 'open-all' | 'clear-override') => {
    onOverride(action);
    setShowModal(false);
    setAuthenticated(false);
    setCode("");
  };

  const handleClose = () => {
    setShowModal(false);
    setAuthenticated(false);
    setCode("");
    setError(false);
  };

  return (
    <>
      <button
        onClick={() => setShowModal(true)}
        className="flex items-center gap-2 px-4 py-2.5 rounded-md bg-gate-closed/10 border border-gate-closed/20 text-gate-closed hover:bg-gate-closed/20 transition-colors font-mono text-sm font-semibold tracking-wider uppercase"
      >
        <AlertTriangle className="w-4 h-4" />
        Emergency
      </button>

      <AnimatePresence>
        {showModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm"
            onClick={handleClose}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-card border border-gate-closed/30 rounded-xl p-6 w-full max-w-sm mx-4 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-5">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-gate-closed" />
                  <h3 className="font-mono font-bold text-foreground tracking-wider">
                    EMERGENCY OVERRIDE
                  </h3>
                </div>
                <button onClick={handleClose} className="text-muted-foreground hover:text-foreground">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {!authenticated ? (
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    Enter admin security code to proceed.
                  </p>
                  <div>
                    <input
                      type="password"
                      value={code}
                      onChange={(e) => { setCode(e.target.value); setError(false); }}
                      onKeyDown={(e) => e.key === "Enter" && handleSubmitCode()}
                      placeholder="Enter code"
                      className="w-full px-4 py-3 bg-muted border border-border rounded-md font-mono text-center text-lg tracking-[0.5em] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-gate-closed/40"
                      maxLength={8}
                      autoFocus
                    />
                    {error && (
                      <motion.p
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="text-xs text-gate-closed font-mono mt-2 text-center"
                      >
                        Invalid security code
                      </motion.p>
                    )}
                  </div>
                  <button
                    onClick={handleSubmitCode}
                    className="w-full py-2.5 rounded-md bg-gate-closed/15 border border-gate-closed/30 text-gate-closed font-mono font-semibold text-sm tracking-wider uppercase hover:bg-gate-closed/25 transition-colors"
                  >
                    Authenticate
                  </button>
                </div>
              ) : (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="space-y-3"
                >
                  <p className="text-sm text-gate-open font-mono mb-4">✓ Authenticated — choose override state:</p>
                  <button
                    onClick={() => handleOverride('lockdown')}
                    className="w-full py-3 rounded-md bg-gate-closed/20 border border-gate-closed/40 text-gate-closed font-mono font-bold text-sm tracking-wider uppercase hover:bg-gate-closed/30 transition-colors"
                  >
                    🔒 Forced Lockdown (Close All)
                  </button>
                  <button
                    onClick={() => handleOverride('open-all')}
                    className="w-full py-3 rounded-md bg-gate-open/20 border border-gate-open/40 text-gate-open font-mono font-bold text-sm tracking-wider uppercase hover:bg-gate-open/30 transition-colors"
                  >
                    🔓 Forced Open (Open All)
                  </button>
                  <button
                    onClick={() => handleOverride('clear-override')}
                    className="w-full py-3 rounded-md bg-muted/60 border border-border text-muted-foreground font-mono font-bold text-sm tracking-wider uppercase hover:bg-muted transition-colors"
                  >
                    ↩ Resume Normal Operation
                  </button>
                </motion.div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default EmergencyOverride;
