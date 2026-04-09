import { motion } from "framer-motion";
import { Activity } from "lucide-react";
import ESP32Settings from "./ESP32Settings";

interface DashboardHeaderProps {
  isLive: boolean;
  esp32Connected: boolean;
  onESP32ConnectionChange: () => void;
}

const DashboardHeader = ({ isLive, esp32Connected, onESP32ConnectionChange }: DashboardHeaderProps) => {
  return (
    <header className="flex items-center justify-between px-6 py-4 border-b border-border bg-card/50">
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <Activity className="w-6 h-6 text-primary" />
          <h1 className="text-xl font-bold font-mono tracking-tight text-foreground">
            INTELI<span className="text-primary">GATE</span>
          </h1>
        </div>
        <div className={`flex items-center gap-2 px-3 py-1 border rounded-full ${
          esp32Connected
            ? "bg-gate-open/10 border-gate-open/20"
            : "bg-warning/10 border-warning/20"
        }`}>
          <motion.div
            className={`w-2 h-2 rounded-full ${esp32Connected ? "bg-gate-open" : "bg-warning"}`}
            animate={{ opacity: [1, 0.3, 1] }}
            transition={{ duration: 1.5, repeat: Infinity }}
          />
          <span className={`text-[10px] font-mono font-semibold uppercase tracking-wider ${
            esp32Connected ? "text-gate-open" : "text-warning"
          }`}>
            {esp32Connected ? "Live — ESP32" : isLive ? "Simulation" : "Offline"}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <span className="text-xs font-mono text-muted-foreground hidden sm:block">
          {new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
        </span>
        <ESP32Settings connected={esp32Connected} onConnectionChange={onESP32ConnectionChange} />
      </div>
    </header>
  );
};

export default DashboardHeader;
