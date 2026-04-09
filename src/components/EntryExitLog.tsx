import { motion } from "framer-motion";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import type { LogEntry } from "@/lib/gateData";

interface EntryExitLogProps {
  logs: LogEntry[];
}

const EntryExitLog = ({ logs }: EntryExitLogProps) => {
  const formatTime = (date: Date) => {
    return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  };

  const formatAgo = (date: Date) => {
    const mins = Math.floor((Date.now() - date.getTime()) / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m ago`;
    return `${Math.floor(mins / 60)}h ago`;
  };

  const sortedLogs = [...logs]
    .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
    .slice(0, 20);

  return (
    <div className="space-y-1 max-h-[360px] overflow-y-auto pr-1 custom-scrollbar">
      {sortedLogs.map((log, i) => (
        <motion.div
          key={log.id}
          initial={{ opacity: 0, x: -8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: i * 0.03 }}
          className="flex items-center gap-3 px-3 py-2 rounded-md bg-muted/30 hover:bg-muted/50 transition-colors"
        >
          <div className={`p-1 rounded ${log.type === 'entry' ? 'bg-gate-open/15' : 'bg-gate-closed/15'}`}>
            {log.type === 'entry' ? (
              <ArrowDownRight className="w-3.5 h-3.5 text-gate-open" />
            ) : (
              <ArrowUpRight className="w-3.5 h-3.5 text-gate-closed" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <span className={`text-xs font-mono font-semibold uppercase ${
              log.type === 'entry' ? 'text-gate-open' : 'text-gate-closed'
            }`}>
              {log.type}
            </span>
            <span className="text-xs text-muted-foreground font-mono ml-2">
              {log.gateId}
            </span>
          </div>
          <div className="text-right">
            <p className="text-xs font-mono text-foreground">{formatTime(log.timestamp)}</p>
            <p className="text-[10px] font-mono text-muted-foreground">{formatAgo(log.timestamp)}</p>
          </div>
        </motion.div>
      ))}
    </div>
  );
};

export default EntryExitLog;
