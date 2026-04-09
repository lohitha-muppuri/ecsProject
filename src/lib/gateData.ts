// Simulated gate management data

export interface LogEntry {
  id: string;
  type: 'entry' | 'exit';
  timestamp: Date;
  gateId: string;
}

export interface HourlyData {
  hour: string;
  entries: number;
  exits: number;
}

export function generateMockLogs(count: number): LogEntry[] {
  const logs: LogEntry[] = [];
  const now = new Date();
  for (let i = 0; i < count; i++) {
    const minutesAgo = Math.floor(Math.random() * 120);
    logs.push({
      id: `log-${i}`,
      type: Math.random() > 0.45 ? 'entry' : 'exit',
      timestamp: new Date(now.getTime() - minutesAgo * 60000),
      gateId: `G${Math.floor(Math.random() * 3) + 1}`,
    });
  }
  return logs.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
}

export function generateHourlyData(): HourlyData[] {
  const hours: HourlyData[] = [];
  for (let h = 6; h <= 22; h++) {
    const label = `${h.toString().padStart(2, '0')}:00`;
    const peakFactor = Math.sin(((h - 6) / 16) * Math.PI) * 0.7 + 0.3;
    const lunchBump = h >= 11 && h <= 13 ? 1.4 : 1;
    const eveningBump = h >= 17 && h <= 19 ? 1.3 : 1;
    const base = Math.floor(40 + Math.random() * 60 * peakFactor * lunchBump * eveningBump);
    hours.push({
      hour: label,
      entries: base,
      exits: Math.floor(base * (0.7 + Math.random() * 0.4)),
    });
  }
  return hours;
}

export function estimateWaitTime(currentInside: number, entryRate: number): number {
  if (entryRate <= 0) return 0;
  const capacity = 500;
  const load = currentInside / capacity;
  return Math.max(1, Math.round(load * 8 + Math.random() * 2));
}

export function getPeakHours(data: HourlyData[]): string[] {
  const sorted = [...data].sort((a, b) => b.entries - a.entries);
  return sorted.slice(0, 3).map(d => d.hour);
}

export function getBestTimes(data: HourlyData[]): string[] {
  const sorted = [...data].sort((a, b) => a.entries - b.entries);
  return sorted.slice(0, 3).map(d => d.hour);
}

export function predictBusyHours(): { hour: string; predicted: number; confidence: number }[] {
  const predictions = [];
  for (let h = 6; h <= 22; h++) {
    const label = `${h.toString().padStart(2, '0')}:00`;
    const peakFactor = Math.sin(((h - 6) / 16) * Math.PI);
    const predicted = Math.floor(30 + peakFactor * 80 + Math.random() * 15);
    const confidence = Math.floor(70 + Math.random() * 25);
    predictions.push({ hour: label, predicted, confidence });
  }
  return predictions;
}
