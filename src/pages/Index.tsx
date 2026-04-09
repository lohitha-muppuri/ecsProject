import { useState, useEffect, useCallback, useRef } from "react";
import { toast } from "sonner";
import DashboardHeader from "@/components/DashboardHeader";
import GateAnimation from "@/components/GateAnimation";
import QueueEstimation from "@/components/QueueEstimation";
import EntryExitLog from "@/components/EntryExitLog";
import TrafficChart from "@/components/TrafficChart";
import PredictionPanel from "@/components/PredictionPanel";
import {
  generateMockLogs,
  generateHourlyData,
  estimateWaitTime,
  getPeakHours,
  getBestTimes,
  predictBusyHours,
  type LogEntry,
} from "@/lib/gateData";
import {
  isConnected as isESP32Connected,
  fetchStatus,
  sendGateAction,
  type ESP32Status,
} from "@/lib/esp32Api";

const Index = () => {
  const [gateOpen, setGateOpen] = useState(true);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [hourlyData] = useState(generateHourlyData);
  const [predictions] = useState(predictBusyHours);
  const [esp32Connected, setEsp32Connected] = useState(isESP32Connected());
  const [esp32Data, setEsp32Data] = useState<ESP32Status | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Derived values — use ESP32 data when connected, otherwise simulation
  const currentInside = esp32Data
    ? esp32Data.total_count
    : Math.abs(
        logs.filter((l) => l.type === "entry").length -
        logs.filter((l) => l.type === "exit").length + 142
      );
  const maxCapacity = esp32Data?.max_capacity ?? 500;
  const entryRate = hourlyData.reduce((sum, h) => sum + h.entries, 0) / hourlyData.length;
  const waitMinutes = estimateWaitTime(currentInside, entryRate);
  const peakHours = getPeakHours(hourlyData);
  const bestTimes = getBestTimes(hourlyData);

  // Sync gate state from ESP32
  useEffect(() => {
    if (esp32Data) {
      setGateOpen(esp32Data.gate_open);
    }
  }, [esp32Data]);

  // Convert ESP32 logs to LogEntry format
  useEffect(() => {
    if (esp32Data?.logs?.length) {
      const espLogs: LogEntry[] = esp32Data.logs.map((l, i) => ({
        id: `esp-${l.ts}-${i}`,
        type: l.type as "entry" | "exit",
        timestamp: new Date(Date.now() - (esp32Data.uptime * 1000 - l.ts)),
        gateId: l.gate,
      }));
      setLogs(espLogs);
    }
  }, [esp32Data]);

  // Poll ESP32 when connected
  const startPolling = useCallback(() => {
    if (pollRef.current) clearInterval(pollRef.current);
    if (!isESP32Connected()) return;

    const poll = async () => {
      try {
        const data = await fetchStatus();
        setEsp32Data(data);
      } catch {
        // silent fail — keep last data
      }
    };

    poll(); // immediate first fetch
    pollRef.current = setInterval(poll, 2000);
  }, []);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (esp32Connected) {
      startPolling();
    } else {
      stopPolling();
      setEsp32Data(null);
    }
    return stopPolling;
  }, [esp32Connected, startPolling, stopPolling]);

  // Simulation mode — mock logs
  useEffect(() => {
    if (!esp32Connected) {
      setLogs(generateMockLogs(30));
    }
  }, [esp32Connected]);

  // Simulation mode — live mock entries
  useEffect(() => {
    if (esp32Connected) return;
    const interval = setInterval(() => {
      const newLog: LogEntry = {
        id: `live-${Date.now()}`,
        type: Math.random() > 0.45 ? "entry" : "exit",
        timestamp: new Date(),
        gateId: `G${Math.floor(Math.random() * 3) + 1}`,
      };
      setLogs((prev) => [newLog, ...prev].slice(0, 50));
    }, 3000);
    return () => clearInterval(interval);
  }, [esp32Connected]);

  const handleGateAction = useCallback(async (action: "open" | "close" | "clear-override") => {
    if (isESP32Connected()) {
      try {
        await sendGateAction(action);
      } catch {
        toast.error("Failed to send command to ESP32");
        return;
      }
    }

    if (action === "open") {
      setGateOpen(true);
      toast.success("🔓 Gate Opened", {
        description: isESP32Connected() ? "Override sent to ESP32." : "Gate forced open.",
      });
    } else if (action === "close") {
      setGateOpen(false);
      toast.error("🔒 Gate Closed", {
        description: isESP32Connected() ? "Override sent to ESP32." : "Gate forced closed.",
      });
    } else {
      toast("↩ Auto Mode Resumed", {
        description: isESP32Connected()
          ? "Override cleared — ESP32 resuming automatic control."
          : "Gate returned to automatic crowd management.",
      });
    }
  }, []);

  const handleESP32ConnectionChange = useCallback(() => {
    const connected = isESP32Connected();
    setEsp32Connected(connected);
    if (connected) {
      toast.success("ESP32 Connected", { description: "Fetching live data from hardware." });
    } else {
      toast("Simulation Mode", { description: "Using mock data." });
    }
  }, []);

  const handleClearGasAlert = useCallback(async () => {
    if (!isESP32Connected()) {
      toast("Gas Alert Cleared", { description: "Simulation: resuming normal operation." });
      return;
    }
    try {
      await sendGateAction("clear-gas-alert");
      toast.success("✅ Gas Alert Cleared", { description: "ESP32 resuming automatic gate control." });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes("403")) {
        toast.error("Gas Still Present", { description: "Cannot clear alert — gas sensor still reading HIGH." });
      } else {
        toast.error("Failed to clear gas alert");
      }
    }
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <DashboardHeader
        isLive
        esp32Connected={esp32Connected}
        onESP32ConnectionChange={handleESP32ConnectionChange}
      />

      <main className="p-4 md:p-6 max-w-[1600px] mx-auto">
        {/* ESP32 status bar when connected */}
        {esp32Connected && esp32Data && (
          <div className="mb-4 flex flex-wrap items-center gap-3 px-4 py-2.5 bg-gate-open/5 border border-gate-open/15 rounded-lg">
            <span className="text-[10px] font-mono text-gate-open uppercase tracking-wider font-bold">ESP32 Live</span>
            <span className="text-xs font-mono text-muted-foreground">
              Entry: <span className="text-foreground font-semibold">{esp32Data.entry_count}</span>
            </span>
            <span className="text-xs font-mono text-muted-foreground">
              Exit: <span className="text-foreground font-semibold">{esp32Data.exit_count}</span>
            </span>
            <span className="text-xs font-mono text-muted-foreground">
              Inside: <span className="text-foreground font-semibold">{esp32Data.total_count}/{esp32Data.max_capacity}</span>
            </span>
            {esp32Data.capacity_locked && (
              <span className="text-[10px] font-mono text-gate-closed bg-gate-closed/15 px-2 py-0.5 rounded uppercase font-bold">
                Capacity Locked
              </span>
            )}
            {esp32Data.override_state === 1 && (
              <span className="text-[10px] font-mono text-gate-closed bg-gate-closed/15 px-2 py-0.5 rounded uppercase font-bold">
                🔒 Forced Close
              </span>
            )}
            {esp32Data.override_state === 2 && (
              <span className="text-[10px] font-mono text-gate-open bg-gate-open/15 px-2 py-0.5 rounded uppercase font-bold">
                🔓 Forced Open
              </span>
            )}
            {esp32Data.emergency && (
              <span className="text-[10px] font-mono text-warning bg-warning/15 px-2 py-0.5 rounded uppercase font-bold">
                ⚠️ Gas Alert Active
              </span>
            )}
            {esp32Data.emergency && !esp32Data.gas_present && (
              <button
                onClick={handleClearGasAlert}
                className="text-[10px] font-mono text-gate-open bg-gate-open/10 border border-gate-open/30 px-2 py-0.5 rounded uppercase font-bold hover:bg-gate-open/20 transition-colors"
              >
                Clear Gas Alert
              </button>
            )}
            <span className="text-[10px] font-mono text-muted-foreground ml-auto">
              Uptime: {Math.floor(esp32Data.uptime / 60)}m
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-5">
          {/* Gate Animation */}
          <section className="lg:col-span-4 bg-card border border-border rounded-xl p-6 flex flex-col items-center justify-center">
            <h2 className="text-xs font-mono uppercase tracking-widest text-muted-foreground mb-6 self-start">
              Gate Status
            </h2>
            <GateAnimation isOpen={gateOpen} onGateAction={handleGateAction} />
          </section>

          {/* Queue Estimation */}
          <section className="lg:col-span-4 bg-card border border-border rounded-xl p-6">
            <h2 className="text-xs font-mono uppercase tracking-widest text-muted-foreground mb-5">
              Queue & Capacity
            </h2>
            <QueueEstimation
              waitMinutes={waitMinutes}
              currentInside={currentInside}
              entryRate={Math.round(entryRate)}
            />
          </section>

          {/* Entry/Exit Log */}
          <section className="lg:col-span-4 bg-card border border-border rounded-xl p-6">
            <h2 className="text-xs font-mono uppercase tracking-widest text-muted-foreground mb-4">
              {esp32Connected ? "Live Hardware Log" : "Live Entry/Exit Log"}
            </h2>
            <EntryExitLog logs={logs} />
          </section>

          {/* Traffic Chart */}
          <section className="lg:col-span-7 bg-card border border-border rounded-xl p-6">
            <h2 className="text-xs font-mono uppercase tracking-widest text-muted-foreground mb-4">
              Entries & Exits per Hour
            </h2>
            <TrafficChart data={hourlyData} />
          </section>

          {/* Predictions */}
          <section className="lg:col-span-5 bg-card border border-border rounded-xl p-6">
            <h2 className="text-xs font-mono uppercase tracking-widest text-muted-foreground mb-4">
              Predictions & Insights
            </h2>
            <PredictionPanel
              peakHours={peakHours}
              bestTimes={bestTimes}
              predictions={predictions}
            />
          </section>
        </div>
      </main>
    </div>
  );
};

export default Index;
