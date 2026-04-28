// ESP32 HTTP API integration layer

export interface ESP32Status {
  entry_count: number;
  exit_count: number;
  total_count: number;
  max_capacity: number;
  gate_open: boolean;
  gate_moving: boolean;
  /** 0 = NORMAL, 1 = FORCED_CLOSE, 2 = FORCED_OPEN */
  override_state: 0 | 1 | 2;
  capacity_locked: boolean;
  /** true when a gas alert is active */
  emergency: boolean;
  gas_present: boolean;
  warming_up: boolean;
  uptime: number;
  logs: { type: "entry" | "exit"; gate: string; ts: number }[];
}

// Default: empty string = simulation mode. Set via settings panel.
let esp32Ip = localStorage.getItem("gatectrl_esp32_ip") || "";

export function getESP32Ip(): string {
  return esp32Ip;
}

export function setESP32Ip(ip: string) {
  esp32Ip = ip.trim();
  localStorage.setItem("gatectrl_esp32_ip", esp32Ip);
}

export function isConnected(): boolean {
  return esp32Ip.length > 0;
}

function baseUrl(): string {
  const ip = esp32Ip.startsWith("http") ? esp32Ip : `http://${esp32Ip}`;
  return ip.replace(/\/$/, "");
}

export async function fetchStatus(): Promise<ESP32Status> {
  const res = await fetch(`${baseUrl()}/api/status`, { signal: AbortSignal.timeout(3000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function sendGateAction(
  action: "open" | "close" | "lockdown" | "open-all" | "reset" | "clear-override" | "cycle_override" | "clear-gas-alert"
): Promise<void> {
  const res = await fetch(`${baseUrl()}/api/gate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action }),
    signal: AbortSignal.timeout(3000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

export async function sendSetMaxCapacity(capacity: number): Promise<void> {
  const res = await fetch(`${baseUrl()}/api/gate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "set-max-capacity", capacity }),
    signal: AbortSignal.timeout(3000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

export async function fetchHardwareTest(): Promise<Record<string, unknown>> {
  const res = await fetch(`${baseUrl()}/api/test`, { signal: AbortSignal.timeout(3000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
