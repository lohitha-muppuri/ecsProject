import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Wifi, WifiOff, Settings, X, CheckCircle, AlertCircle } from "lucide-react";
import { getESP32Ip, setESP32Ip, sendSetCount } from "@/lib/esp32Api";
import { toast } from "sonner";

interface ESP32SettingsProps {
  connected: boolean;
  onConnectionChange: () => void;
}

const ESP32Settings = ({ connected, onConnectionChange }: ESP32SettingsProps) => {
  const [open, setOpen] = useState(false);
  const [ip, setIp] = useState(getESP32Ip());
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<"ok" | "fail" | null>(null);
  const [manualCount, setManualCount] = useState("");
  const [settingCount, setSettingCount] = useState(false);

  const handleSave = () => {
    setESP32Ip(ip);
    onConnectionChange();
    setOpen(false);
  };

  const handleDisconnect = () => {
    setESP32Ip("");
    setIp("");
    setTestResult(null);
    onConnectionChange();
    setOpen(false);
  };

  const handleSetCount = async () => {
    const num = parseInt(manualCount);
    if (isNaN(num) || num < 0) {
      toast.error("Invalid count");
      return;
    }
    setSettingCount(true);
    try {
      await sendSetCount(num);
      toast.success("Count updated on hardware");
      setManualCount("");
    } catch {
      toast.error("Failed to set count");
    }
    setSettingCount(false);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const url = ip.startsWith("http") ? ip : `http://${ip}`;
      const res = await fetch(`${url.replace(/\/$/, "")}/api/status`, {
        signal: AbortSignal.timeout(3000),
      });
      setTestResult(res.ok ? "ok" : "fail");
    } catch {
      setTestResult("fail");
    }
    setTesting(false);
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={`flex items-center gap-2 px-3 py-2 rounded-md border text-xs font-mono font-semibold tracking-wider uppercase transition-colors ${
          connected
            ? "bg-gate-open/10 border-gate-open/20 text-gate-open hover:bg-gate-open/20"
            : "bg-muted/50 border-border text-muted-foreground hover:bg-muted"
        }`}
      >
        {connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
        {connected ? "ESP32" : "Sim Mode"}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm"
            onClick={() => setOpen(false)}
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
                  <Settings className="w-5 h-5 text-primary" />
                  <h3 className="font-mono font-bold text-foreground tracking-wider">
                    ESP32 Connection
                  </h3>
                </div>
                <button onClick={() => setOpen(false)} className="text-muted-foreground hover:text-foreground">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="text-xs font-mono text-muted-foreground mb-1.5 block">
                    ESP32 IP Address
                  </label>
                  <input
                    type="text"
                    value={ip}
                    onChange={(e) => { setIp(e.target.value); setTestResult(null); }}
                    placeholder="192.168.1.100"
                    className="w-full px-4 py-3 bg-muted border border-border rounded-md font-mono text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>

                {testResult && (
                  <div className={`flex items-center gap-2 text-xs font-mono ${
                    testResult === "ok" ? "text-gate-open" : "text-gate-closed"
                  }`}>
                    {testResult === "ok" ? <CheckCircle className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                    {testResult === "ok" ? "Connected successfully!" : "Connection failed — check IP and WiFi"}
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    onClick={handleTest}
                    disabled={!ip.trim() || testing}
                    className="flex-1 py-2.5 rounded-md bg-muted border border-border text-foreground font-mono font-semibold text-xs tracking-wider uppercase hover:bg-muted/80 transition-colors disabled:opacity-40"
                  >
                    {testing ? "Testing…" : "Test"}
                  </button>
                  <button
                    onClick={handleSave}
                    disabled={!ip.trim()}
                    className="flex-1 py-2.5 rounded-md bg-primary/15 border border-primary/30 text-primary font-mono font-semibold text-xs tracking-wider uppercase hover:bg-primary/25 transition-colors disabled:opacity-40"
                  >
                    Connect
                  </button>
                </div>

                {connected && (
                  <>
                    <button
                      onClick={handleDisconnect}
                      className="w-full py-2 rounded-md bg-gate-closed/10 border border-gate-closed/20 text-gate-closed font-mono text-xs tracking-wider uppercase hover:bg-gate-closed/20 transition-colors"
                    >
                      Disconnect → Simulation Mode
                    </button>
                    
                    <div className="pt-4 mt-2 border-t border-border">
                      <label className="text-xs font-mono text-muted-foreground mb-1.5 block">
                        Override Hardware Count
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          value={manualCount}
                          onChange={(e) => setManualCount(e.target.value)}
                          placeholder="New total count..."
                          min="0"
                          className="flex-1 px-3 py-2 bg-muted border border-border rounded-md font-mono text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                        />
                        <button
                          onClick={handleSetCount}
                          disabled={!manualCount || settingCount}
                          className="px-4 py-2 rounded-md bg-gate-open/15 border border-gate-open/30 text-gate-open font-mono font-semibold text-xs tracking-wider uppercase hover:bg-gate-open/25 transition-colors disabled:opacity-40"
                        >
                          {settingCount ? "..." : "Set"}
                        </button>
                      </div>
                    </div>
                  </>
                )}

                <p className="text-[10px] text-muted-foreground font-mono leading-relaxed">
                  Enter the IP shown in ESP32 Serial Monitor after WiFi connects.
                  Leave empty for simulation mode with mock data.
                </p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default ESP32Settings;
