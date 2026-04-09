import { motion } from "framer-motion";
import { Clock, TrendingDown, BarChart3, Sparkles } from "lucide-react";

interface PredictionPanelProps {
  peakHours: string[];
  bestTimes: string[];
  predictions: { hour: string; predicted: number; confidence: number }[];
}

const PredictionPanel = ({ peakHours, bestTimes, predictions }: PredictionPanelProps) => {
  const topPredictions = predictions
    .sort((a, b) => b.predicted - a.predicted)
    .slice(0, 5);

  return (
    <div className="space-y-5">
      {/* Best time to visit */}
      <div className="bg-gate-open/5 border border-gate-open/15 rounded-lg p-4">
        <div className="flex items-center gap-2 mb-3">
          <Sparkles className="w-4 h-4 text-gate-open" />
          <h4 className="text-xs font-mono font-semibold uppercase tracking-wider text-gate-open">
            Best Time to Visit
          </h4>
        </div>
        <div className="flex gap-2 flex-wrap">
          {bestTimes.map((time, i) => (
            <motion.span
              key={time}
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: i * 0.1 }}
              className="px-3 py-1.5 bg-gate-open/10 border border-gate-open/20 rounded-md text-sm font-mono font-bold text-gate-open"
            >
              {time}
            </motion.span>
          ))}
        </div>
      </div>

      {/* Peak hours */}
      <div className="bg-gate-closed/5 border border-gate-closed/15 rounded-lg p-4">
        <div className="flex items-center gap-2 mb-3">
          <TrendingDown className="w-4 h-4 text-gate-closed" />
          <h4 className="text-xs font-mono font-semibold uppercase tracking-wider text-gate-closed">
            Peak Hours (Avoid)
          </h4>
        </div>
        <div className="flex gap-2 flex-wrap">
          {peakHours.map((time, i) => (
            <motion.span
              key={time}
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: i * 0.1 }}
              className="px-3 py-1.5 bg-gate-closed/10 border border-gate-closed/20 rounded-md text-sm font-mono font-bold text-gate-closed"
            >
              {time}
            </motion.span>
          ))}
        </div>
      </div>

      {/* Predicted busy hours */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <BarChart3 className="w-4 h-4 text-warning" />
          <h4 className="text-xs font-mono font-semibold uppercase tracking-wider text-muted-foreground">
            Predicted Busy Hours
          </h4>
        </div>
        <div className="space-y-2">
          {topPredictions.map((p, i) => (
            <motion.div
              key={p.hour}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.08 }}
              className="flex items-center gap-3"
            >
              <span className="text-xs font-mono text-muted-foreground w-12">{p.hour}</span>
              <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                <motion.div
                  className="h-full bg-warning/70 rounded-full"
                  initial={{ width: 0 }}
                  animate={{ width: `${(p.predicted / 120) * 100}%` }}
                  transition={{ duration: 0.6, delay: i * 0.1 }}
                />
              </div>
              <span className="text-[10px] font-mono text-muted-foreground w-16 text-right">
                ~{p.predicted} | {p.confidence}%
              </span>
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default PredictionPanel;
