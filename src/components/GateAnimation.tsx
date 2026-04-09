import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ShieldCheck, ShieldX, Lock, Unlock, KeyRound, X } from "lucide-react";

interface GateAnimationProps {
  isOpen: boolean;
  onGateAction: (action: "open" | "close" | "clear-override") => void;
}

const GATE_PIN = "9999";

const GateAnimation = ({ isOpen, onGateAction }: GateAnimationProps) => {
  const [showModal, setShowModal] = useState(false);
  const [pin, setPin] = useState("");
  const [error, setError] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);

  const handleSubmitPin = () => {
    if (pin === GATE_PIN) {
      setAuthenticated(true);
      setError(false);
    } else {
      setError(true);
      setPin("");
    }
  };

  const handleAction = (action: "open" | "close" | "clear-override") => {
    onGateAction(action);
    setShowModal(false);
    setAuthenticated(false);
    setPin("");
  };

  const handleClose = () => {
    setShowModal(false);
    setAuthenticated(false);
    setPin("");
    setError(false);
  };

  return (
    <div className="relative flex flex-col items-center gap-6">
      {/* Gate visual */}
      <div className="relative w-64 h-48 flex items-center justify-center">
        <div className="absolute inset-0 rounded-lg border-2 border-border bg-muted/30 overflow-hidden">
          <div className="absolute inset-0 grid-pattern opacity-30" />
        </div>

        <div className="relative w-full h-full flex items-center justify-center overflow-hidden rounded-lg">
          {/* Left door */}
          <motion.div
            className="absolute left-0 top-0 h-full bg-secondary border-r border-border"
            style={{ originX: 0 }}
            animate={{ width: isOpen ? "0%" : "50%" }}
            transition={{ duration: 0.8, ease: [0.4, 0, 0.2, 1] }}
          >
            <div className="absolute inset-0 flex items-center justify-center opacity-40">
              <div className="w-1 h-3/4 bg-border rounded-full" />
            </div>
          </motion.div>

          {/* Right door */}
          <motion.div
            className="absolute right-0 top-0 h-full bg-secondary border-l border-border"
            style={{ originX: 1 }}
            animate={{ width: isOpen ? "0%" : "50%" }}
            transition={{ duration: 0.8, ease: [0.4, 0, 0.2, 1] }}
          >
            <div className="absolute inset-0 flex items-center justify-center opacity-40">
              <div className="w-1 h-3/4 bg-border rounded-full" />
            </div>
          </motion.div>

          {/* Center icon */}
          <AnimatePresence mode="wait">
            <motion.div
              key={isOpen ? "open" : "closed"}
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0, opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="relative z-10"
            >
              {isOpen ? (
                <motion.div
                  animate={{ y: [0, -4, 0] }}
                  transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
                >
                  <Unlock className="w-12 h-12 text-gate-open" />
                </motion.div>
              ) : (
                <motion.div
                  animate={{ scale: [1, 1.05, 1] }}
                  transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
                >
                  <Lock className="w-12 h-12 text-gate-closed" />
                </motion.div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Glow effect */}
        <motion.div
          className="absolute -inset-2 rounded-xl opacity-30 pointer-events-none"
          animate={{
            boxShadow: isOpen
              ? "0 0 30px hsl(142 72% 48% / 0.3), 0 0 80px hsl(142 72% 48% / 0.1)"
              : "0 0 30px hsl(0 72% 52% / 0.3), 0 0 80px hsl(0 72% 52% / 0.1)",
          }}
          transition={{ duration: 0.6 }}
        />
      </div>

      {/* Status indicator */}
      <div className="flex items-center gap-3">
        <motion.div
          className={`w-3 h-3 rounded-full ${isOpen ? "bg-gate-open" : "bg-gate-closed"}`}
          animate={{ opacity: [1, 0.4, 1] }}
          transition={{ duration: 1.5, repeat: Infinity }}
        />
        <span className="font-mono text-sm tracking-wider uppercase text-muted-foreground">
          Gate Status:
        </span>
        <AnimatePresence mode="wait">
          <motion.span
            key={isOpen ? "open" : "closed"}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className={`font-mono font-bold text-lg tracking-wider ${
              isOpen ? "text-gate-open" : "text-gate-closed"
            }`}
          >
            {isOpen ? "OPEN" : "CLOSED"}
          </motion.span>
        </AnimatePresence>
      </div>

      {/* Status badge */}
      <div className="flex items-center gap-2">
        {isOpen ? (
          <ShieldCheck className="w-4 h-4 text-gate-open" />
        ) : (
          <ShieldX className="w-4 h-4 text-gate-closed" />
        )}
        <span className="text-xs text-muted-foreground font-mono">
          {isOpen ? "Entry permitted" : "Entry blocked"}
        </span>
      </div>

      {/* Manual Control button */}
      <button
        id="gate-manual-control-btn"
        onClick={() => setShowModal(true)}
        className="flex items-center gap-2 px-6 py-2.5 rounded-md font-mono font-semibold text-sm tracking-wider uppercase transition-all duration-300 bg-primary/10 text-primary border border-primary/20 hover:bg-primary/20"
      >
        <KeyRound className="w-4 h-4" />
        Manual Control
      </button>

      {/* PIN Modal */}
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
              className="bg-card border border-border rounded-xl p-6 w-full max-w-sm mx-4 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-5">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-primary" />
                  <h3 className="font-mono font-bold text-foreground tracking-wider">
                    GATE MANUAL CONTROL
                  </h3>
                </div>
                <button
                  id="gate-modal-close-btn"
                  onClick={handleClose}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {!authenticated ? (
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    Enter security PIN to control the gate.
                  </p>
                  <div>
                    <input
                      id="gate-pin-input"
                      type="password"
                      value={pin}
                      onChange={(e) => { setPin(e.target.value); setError(false); }}
                      onKeyDown={(e) => e.key === "Enter" && handleSubmitPin()}
                      placeholder="Enter PIN"
                      className="w-full px-4 py-3 bg-muted border border-border rounded-md font-mono text-center text-lg tracking-[0.5em] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                      maxLength={8}
                      autoFocus
                    />
                    {error && (
                      <motion.p
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="text-xs text-gate-closed font-mono mt-2 text-center"
                      >
                        Incorrect PIN
                      </motion.p>
                    )}
                  </div>
                  <button
                    id="gate-pin-submit-btn"
                    onClick={handleSubmitPin}
                    className="w-full py-2.5 rounded-md bg-primary/15 border border-primary/30 text-primary font-mono font-semibold text-sm tracking-wider uppercase hover:bg-primary/25 transition-colors"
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
                  <p className="text-sm text-gate-open font-mono mb-4">
                    ✓ Authenticated — choose action:
                  </p>
                  <button
                    id="gate-action-open-btn"
                    onClick={() => handleAction("open")}
                    className="w-full py-3 rounded-md bg-gate-open/20 border border-gate-open/40 text-gate-open font-mono font-bold text-sm tracking-wider uppercase hover:bg-gate-open/30 transition-colors"
                  >
                    🔓 Force Open Gate
                  </button>
                  <button
                    id="gate-action-close-btn"
                    onClick={() => handleAction("close")}
                    className="w-full py-3 rounded-md bg-gate-closed/20 border border-gate-closed/40 text-gate-closed font-mono font-bold text-sm tracking-wider uppercase hover:bg-gate-closed/30 transition-colors"
                  >
                    🔒 Force Close Gate
                  </button>
                  <button
                    id="gate-action-resume-btn"
                    onClick={() => handleAction("clear-override")}
                    className="w-full py-3 rounded-md bg-muted/60 border border-border text-muted-foreground font-mono font-bold text-sm tracking-wider uppercase hover:bg-muted transition-colors"
                  >
                    ↩ Resume Auto Mode
                  </button>
                </motion.div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default GateAnimation;
