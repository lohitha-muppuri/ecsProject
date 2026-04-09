import { motion } from "framer-motion";
import { Clock, Users, TrendingUp, Zap } from "lucide-react";

interface QueueEstimationProps {
  waitMinutes: number;
  currentInside: number;
  entryRate: number;
}

const QueueEstimation = ({ waitMinutes, currentInside, entryRate }: QueueEstimationProps) => {
  const loadPercent = Math.min(100, Math.round((currentInside / 500) * 100));
  const urgency = waitMinutes <= 2 ? "low" : waitMinutes <= 5 ? "medium" : "high";

  return (
    <div className="space-y-5">
      {/* Wait time display */}
      <div className="text-center">
        <p className="text-xs font-mono uppercase tracking-widest text-muted-foreground mb-2">
          Estimated Wait
        </p>
        <motion.div
          key={waitMinutes}
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="flex items-baseline justify-center gap-2"
        >
          <span className={`text-5xl font-mono font-bold ${
            urgency === "low" ? "text-gate-open" : urgency === "medium" ? "text-warning" : "text-gate-closed"
          }`}>
            ~{waitMinutes}
          </span>
          <span className="text-lg text-muted-foreground font-mono">min</span>
        </motion.div>
      </div>

      {/* Capacity bar */}
      <div>
        <div className="flex justify-between items-center mb-1.5">
          <span className="text-xs font-mono text-muted-foreground">Capacity</span>
          <span className="text-xs font-mono text-muted-foreground">{loadPercent}%</span>
        </div>
        <div className="h-2 bg-muted rounded-full overflow-hidden">
          <motion.div
            className={`h-full rounded-full ${
              loadPercent < 50 ? "bg-gate-open" : loadPercent < 80 ? "bg-warning" : "bg-gate-closed"
            }`}
            initial={{ width: 0 }}
            animate={{ width: `${loadPercent}%` }}
            transition={{ duration: 0.8, ease: "easeOut" }}
          />
        </div>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-muted/50 rounded-md p-3 text-center">
          <Users className="w-4 h-4 mx-auto mb-1 text-info" />
          <p className="text-lg font-mono font-bold text-foreground">{currentInside}</p>
          <p className="text-[10px] font-mono text-muted-foreground uppercase">Inside</p>
        </div>
        <div className="bg-muted/50 rounded-md p-3 text-center">
          <TrendingUp className="w-4 h-4 mx-auto mb-1 text-gate-open" />
          <p className="text-lg font-mono font-bold text-foreground">{entryRate}</p>
          <p className="text-[10px] font-mono text-muted-foreground uppercase">Per Hour</p>
        </div>
        <div className="bg-muted/50 rounded-md p-3 text-center">
          <Zap className="w-4 h-4 mx-auto mb-1 text-warning" />
          <p className="text-lg font-mono font-bold text-foreground">
            {Math.round(entryRate / 60)}
          </p>
          <p className="text-[10px] font-mono text-muted-foreground uppercase">Per Min</p>
        </div>
      </div>
    </div>
  );
};

export default QueueEstimation;
