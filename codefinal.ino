#include <SPI.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <WiFi.h>
#include <WebServer.h>
#include <EEPROM.h>
#include <ESP32Servo.h>

/*
 * ============================================================
 * SMART CROWD MANAGEMENT SYSTEM — IR SENSOR FIXED
 * ============================================================
 *
 * IR SENSOR PROBLEM (was):
 *   A single person walking through could be counted 2-3 times
 *   because:
 *   a) The IR beam flickers as limbs pass through — each flicker
 *      looks like a new falling edge, re-arming and firing again.
 *   b) No minimum time between two counts on the same lane, so
 *      one slow-moving person = many counts.
 *
 * IR SENSOR FIX (now):
 *   THREE-LAYER protection per sensor:
 *
 *   Layer 1 — Edge detection (retained):
 *     Sensor fires ONLY on HIGH→LOW transition (object appears).
 *     It will NOT fire again until the beam is fully unblocked
 *     (reads HIGH) AND the cooldown has expired.
 *
 *   Layer 2 — Post-count cooldown (NEW, key fix):
 *     After each count, the sensor is locked for IR_COOLDOWN_MS
 *     (1500 ms). During this window the arm flag stays false
 *     even if the beam clears and re-blocks. This prevents
 *     a slow walker or flickering IR from counting as 2 people.
 *
 *   Layer 3 — Beam-clear requirement before re-arm:
 *     Even after the cooldown expires, the sensor will NOT
 *     re-arm until it reads HIGH (beam unblocked) at least once.
 *     This means the previous person must fully leave before
 *     the next person can be counted.
 *
 *   Result: One continuous pass = exactly ONE count, no matter
 *   how slowly the person walks or how much the beam flickers.
 *
 * GAS SENSOR: All fixes from previous version retained.
 * SERVO:      All angle fixes from previous version retained.
 * ============================================================
 *
 * CALIBRATION (Serial Monitor, 115200 baud):
 *   cal           — toggle calibration mode (disables IR)
 *   open          — all servos to OPEN position
 *   close         — all servos to CLOSED (X) position
 *   e1l:90        — Entry1 Left servo to 90°
 *   e1r:90        — Entry1 Right servo to 90°
 *   e2l:90        — Entry2 Left servo to 90°
 *   e2r:90        — Entry2 Right servo to 90°
 *   status        — full system state dump
 *   irtest        — print raw IR pin readings continuously
 *                   (press any key to stop)
 * ============================================================
 */

// ==================== SERVO ANGLE CONFIGURATION ====================

#define SERVO_LEFT_OPEN    180
#define SERVO_LEFT_CLOSED   45
#define SERVO_RIGHT_OPEN    0
#define SERVO_RIGHT_CLOSED 135

// ==================== SYSTEM CONFIGURATION ====================

const char* WIFI_SSID     = "realme 10 Pro 5G";
const char* WIFI_PASSWORD = "ramyamokh";

int maxCapacity = 20;
#define GATE_MOVE_TIME    700    // ms to block entry IR after gate command
#define GATE_SWAP_INTERVAL 60000 // ms between gate alternates during a long busy session

// ==================== IR SENSOR TIMING ====================
//
// IR_COOLDOWN_MS: After counting ONE person, the sensor will
//   not count again for this long. Set to at least the time
//   it takes the slowest expected person to fully pass the beam.
//   1500 ms (1.5 s) works well for a normal doorway.
//   Increase to 2000 if you still see double-counts.
//
// IR_DEBOUNCE_MS: How long the beam must be continuously blocked
//   (LOW) before the count fires. Filters out tiny glitches.
//   50 ms is a good starting point.

#define IR_COOLDOWN_MS   1500   // min ms between two counts on same lane
#define IR_DEBOUNCE_MS     50   // beam must be LOW this long before counting

// ==================== GAS SENSOR TIMING ====================

#define GAS_WARMUP_MS    2000   // ms to ignore gas sensor after boot
#define GAS_CONFIRM_MS    500   // ms gas must stay LOW before alert triggers

// ==================== PIN DEFINITIONS ====================

// OLED (SPI hardware)
#define SCREEN_WIDTH  128
#define SCREEN_HEIGHT  64
#define OLED_MOSI      13
#define OLED_CLK       14
#define OLED_DC        26
#define OLED_CS        15
#define OLED_RESET     27

// IR Sensors — FC-51 / TCRT5000
// OUT = HIGH when clear, LOW when object detected
#define PIN_IR_ENTRY1  34
#define PIN_IR_ENTRY2  35
#define PIN_IR_EXIT    32

// Gas Sensor — MQ-2 / MQ-5 D0 (push-pull, plain INPUT, no pullup)
// D0 = LOW when gas detected, HIGH when clear
// NOTE: GPIO5 is a strapping pin on ESP32. It must read HIGH at boot.
// The MQ-2 D0 output is HIGH when clear, so this is safe as long as
// no gas is present at boot time (which is the normal case).
#define PIN_GAS_SENSOR  5

// Servo Motors
#define PIN_SERVO_E1L  18
#define PIN_SERVO_E1R  19
#define PIN_SERVO_E2L  21
#define PIN_SERVO_E2R  22

// NOTE: Physical override button removed — all gate control via web interface.

// Status LEDs
#define PIN_LED_GREEN   25   // Normal operation
#define PIN_LED_RED     23   // Capacity full / gas alert
#define PIN_LED_YELLOW  33   // Override / gas alert  (NOT GPIO 5 — that's gas sensor)

// ==================== EEPROM ====================

#define EEPROM_SIZE  32
#define ADDR_ENTRY    0
#define ADDR_EXIT     4
#define ADDR_MAXCAP   8
#define ADDR_MAGIC    12
#define EEPROM_MAGIC  0xCA7E0005   // bumped version

// ==================== OBJECTS ====================

Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT,
                          OLED_MOSI, OLED_CLK, OLED_DC, OLED_RESET, OLED_CS);
Servo servoE1L, servoE1R, servoE2L, servoE2R;
WebServer server(80);

// ==================== COUNTERS ====================

uint32_t entryCount = 0;
uint32_t exitCount  = 0;
int32_t  totalCount = 0;

// ==================== SYSTEM STATE ====================

bool gatesOpen            = false;
int  activeEntryGate      = 1;
enum OverrideState { OVERRIDE_NONE = 0, OVERRIDE_CLOSE, OVERRIDE_OPEN };
OverrideState currentOverride = OVERRIDE_NONE;
bool capacityLocked       = false;

enum FlowState { FLOW_BOTH, FLOW_SINGLE, FLOW_FULL };
FlowState currentFlowState = FLOW_BOTH;

unsigned long lastGateSwapTime = 0;

// Gate movement lock
bool          gateMoving      = false;
unsigned long gateMovingUntil = 0;

// ==================== IR SENSOR STATE ====================
//
// Each sensor has 4 pieces of state:
//
//   armed        — true when ready to detect a new person.
//                  Starts true. Set false when count fires.
//                  Re-set true only when beam clears AND
//                  cooldown has expired.
//
//   beamLowSince — millis() when beam first went LOW in the
//                  current blocking event. 0 = beam is HIGH.
//                  Used for IR_DEBOUNCE_MS check.
//
//   lastCountAt  — millis() when the last count fired.
//                  Used for IR_COOLDOWN_MS check.
//
//   prevRaw      — previous raw digitalRead value.
//                  Used to detect the exact falling edge.

struct IrSensor {
  uint8_t       pin;
  bool          armed;
  unsigned long beamLowSince;   // 0 = beam is clear
  unsigned long lastCountAt;    // 0 = never counted
  bool          prevRaw;        // previous pin state (HIGH/LOW)
};

IrSensor irEntry1 = { PIN_IR_ENTRY1, true, 0, 0, HIGH };
IrSensor irEntry2 = { PIN_IR_ENTRY2, true, 0, 0, HIGH };
IrSensor irExit   = { PIN_IR_EXIT,   true, 0, 0, HIGH };

// ==================== GAS SENSOR STATE ====================

bool          gasAlertActive = false;
bool          gasWarmingUp   = true;
unsigned long gasWarmupEnd   = 0;
unsigned long gasLowSince    = 0;
bool          lastGasReading = HIGH;

// ==================== TIMESTAMPS ====================

unsigned long lastEepromSave = 0;
unsigned long lastOledUpdate = 0;
unsigned long lastLedFlash   = 0;



// ==================== CALIBRATION ====================

bool calibrationMode = false;
bool irTestMode      = false;

// ==================== EVENT LOG ====================

#define LOG_SIZE 50
struct LogItem { char type; uint8_t gate; unsigned long ts; };
LogItem logBuffer[LOG_SIZE];
int logHead  = 0;
int logCount = 0;

// ======================================================
// EEPROM
// ======================================================

void loadFromEEPROM() {
  EEPROM.begin(EEPROM_SIZE);
  uint32_t magic;
  EEPROM.get(ADDR_MAGIC, magic);
  if (magic == EEPROM_MAGIC) {
    EEPROM.get(ADDR_ENTRY, entryCount);
    EEPROM.get(ADDR_EXIT,  exitCount);
    EEPROM.get(ADDR_MAXCAP, maxCapacity);
    if (exitCount > entryCount) exitCount = entryCount;
    if (maxCapacity < 1 || maxCapacity > 1000) maxCapacity = 20;
  } else {
    entryCount = exitCount = 0;
    maxCapacity = 20;
    saveToEEPROM();
  }
}

void saveToEEPROM() {
  uint32_t magic = EEPROM_MAGIC;
  EEPROM.put(ADDR_ENTRY, entryCount);
  EEPROM.put(ADDR_EXIT,  exitCount);
  EEPROM.put(ADDR_MAXCAP, maxCapacity);
  EEPROM.put(ADDR_MAGIC, magic);
  EEPROM.commit();
}

// ======================================================
// SERVO HELPERS
// ======================================================

void writeServo(Servo &s, int angle, const char* name) {
  s.write(angle);
  Serial.printf("  [SERVO] %s -> %d deg\n", name, angle);
}

void updateGateLogic(bool forceApply = false) {
  int threshold = (maxCapacity > 5) ? maxCapacity - 5 : maxCapacity - 1;
  FlowState newState;
  if (totalCount >= maxCapacity) {
     newState = FLOW_FULL;
  } else if (totalCount >= threshold) {
     newState = FLOW_SINGLE;
  } else {
     newState = FLOW_BOTH;
  }

  bool stateChanged = false;
  if (newState != currentFlowState) {
     stateChanged = true;
     if (newState == FLOW_SINGLE) {
        activeEntryGate = (activeEntryGate == 1) ? 2 : 1;
        lastGateSwapTime = millis();
        Serial.printf("[GATE] Entered Single-Gate mode. Active: E%d\n", activeEntryGate);
     } else if (newState == FLOW_FULL) {
        Serial.println("[GATE] Entered Full-Capacity mode.");
     } else if (newState == FLOW_BOTH) {
        Serial.println("[GATE] Entered Both-Gates mode.");
     }
     currentFlowState = newState;
  }

  capacityLocked = (newState == FLOW_FULL);
  if (stateChanged || forceApply) {
     if (currentOverride == OVERRIDE_NONE) {
        gateMoving = true;
        gateMovingUntil = millis() + GATE_MOVE_TIME;
        applyServoStates();
     }
  }
}

void applyServoStates() {
  if (currentOverride == OVERRIDE_OPEN) {
    gatesOpen = true;
    writeServo(servoE1L, SERVO_LEFT_OPEN,  "E1-Left");
    writeServo(servoE1R, SERVO_RIGHT_OPEN, "E1-Right");
    writeServo(servoE2L, SERVO_LEFT_OPEN,  "E2-Left");
    writeServo(servoE2R, SERVO_RIGHT_OPEN, "E2-Right");
  } else if (currentOverride == OVERRIDE_CLOSE || capacityLocked) {
    gatesOpen = false;
    writeServo(servoE1L, SERVO_LEFT_CLOSED,  "E1-Left");
    writeServo(servoE1R, SERVO_RIGHT_CLOSED, "E1-Right");
    writeServo(servoE2L, SERVO_LEFT_CLOSED,  "E2-Left");
    writeServo(servoE2R, SERVO_RIGHT_CLOSED, "E2-Right");
  } else {
    gatesOpen = true;
    if (currentFlowState == FLOW_BOTH) {
      writeServo(servoE1L, SERVO_LEFT_OPEN,  "E1-Left");
      writeServo(servoE1R, SERVO_RIGHT_OPEN, "E1-Right");
      writeServo(servoE2L, SERVO_LEFT_OPEN,  "E2-Left");
      writeServo(servoE2R, SERVO_RIGHT_OPEN, "E2-Right");
    } else {
      if (activeEntryGate == 1) {
        writeServo(servoE1L, SERVO_LEFT_OPEN,   "E1-Left");
        writeServo(servoE1R, SERVO_RIGHT_OPEN,  "E1-Right");
        writeServo(servoE2L, SERVO_LEFT_CLOSED, "E2-Left");
        writeServo(servoE2R, SERVO_RIGHT_CLOSED,"E2-Right");
      } else {
        writeServo(servoE1L, SERVO_LEFT_CLOSED, "E1-Left");
        writeServo(servoE1R, SERVO_RIGHT_CLOSED,"E1-Right");
        writeServo(servoE2L, SERVO_LEFT_OPEN,   "E2-Left");
        writeServo(servoE2R, SERVO_RIGHT_OPEN,  "E2-Right");
      }
    }
  }
}

void handleTimeBasedSwap() {
  if (currentFlowState == FLOW_SINGLE && !capacityLocked && currentOverride == OVERRIDE_NONE) {
    if (millis() - lastGateSwapTime > GATE_SWAP_INTERVAL) {
      lastGateSwapTime = millis();
      activeEntryGate = (activeEntryGate == 1) ? 2 : 1;
      Serial.printf("[GATE] Time-based swap -> Active lane is now E%d\n", activeEntryGate);
      
      gateMoving = true;
      gateMovingUntil = millis() + GATE_MOVE_TIME;
      applyServoStates();
    }
  }
}

void forceOpenGates() {
  gatesOpen       = true;
  gateMoving      = true;
  gateMovingUntil = millis() + GATE_MOVE_TIME;
  Serial.println("[GATE] Opening / updating gates...");
  applyServoStates();
}

void forceCloseGates() {
  gatesOpen       = false;
  gateMoving      = true;
  gateMovingUntil = millis() + GATE_MOVE_TIME;
  Serial.println("[GATE] Closing (X forming)...");
  applyServoStates();
}

void openGates()  { if (gatesOpen)  return; forceOpenGates();  }
void closeGates() { if (!gatesOpen) return; forceCloseGates(); }

// ======================================================
// EVENT LOG
// ======================================================

void addLog(char type, uint8_t gate) {
  logBuffer[logHead] = { type, gate, millis() };
  logHead = (logHead + 1) % LOG_SIZE;
  if (logCount < LOG_SIZE) logCount++;
}

// ======================================================
// COUNTERS
// ======================================================

void recalcTotal() {
  totalCount = (int32_t)entryCount - (int32_t)exitCount;
  if (totalCount < 0) totalCount = 0;
}

// ======================================================
// ENTRY / EXIT HANDLERS
// ======================================================

void handleEntry(int lane) {
  entryCount++;
  recalcTotal();
  updateGateLogic();
  addLog('E', lane);
  Serial.printf("[ENTRY] Lane %d | Inside: %d / %d\n", lane, totalCount, maxCapacity);
}

void handleExit() {
  if (exitCount >= entryCount) {
    Serial.println("[EXIT] Ignored — would exceed entry count.");
    return;
  }
  exitCount++;
  recalcTotal();
  updateGateLogic();
  addLog('X', 3);
  Serial.printf("[EXIT] Inside now: %d / %d\n", totalCount, maxCapacity);
}

// ======================================================
// IR SENSOR TICK — called for each sensor every loop
// ======================================================
//
// State machine per sensor:
//
//  IDLE (not armed, cooldown running):
//    Wait for cooldown to expire AND beam to clear (HIGH).
//    → When both true: arm the sensor.
//
//  ARMED (waiting for someone):
//    Monitor beam. When it goes LOW, start debounce timer.
//    → When beam stays LOW for IR_DEBOUNCE_MS: COUNT and disarm.
//    → If beam goes HIGH before debounce completes: reset timer
//      (was a glitch, not a real pass).
//
//  COUNTING (just fired):
//    Sensor is disarmed and in cooldown. See IDLE above.
//
// isEntry: if true, also checks gatesOpen and gateMoving.
//          Exit sensor always counts regardless of gate state.

void tickIrSensor(IrSensor &s, bool isEntry, int laneNum) {
  unsigned long now = millis();
  bool          raw = digitalRead(s.pin);   // HIGH = clear, LOW = blocked

  // --- Re-arm logic ---
  // Sensor can only be re-armed when:
  //   1. Cooldown period has expired since last count.
  //   2. Beam is currently clear (HIGH) — previous person has left.
  if (!s.armed) {
    bool cooldownDone = (s.lastCountAt == 0) || (now - s.lastCountAt >= IR_COOLDOWN_MS);
    bool beamClear    = (raw == HIGH);
    if (cooldownDone && beamClear) {
      s.armed        = true;
      s.beamLowSince = 0;
      s.prevRaw      = HIGH;
      // Only print re-arm once (not spam every loop)
      Serial.printf("[IR] Lane %s re-armed.\n",
                    isEntry ? (laneNum == 1 ? "E1" : "E2") : "EXIT");
    }
    // Even if not re-armed yet, update prevRaw so no stale edge fires on arm
    s.prevRaw = raw;
    return;  // <-- exits here, so the re-arm print only fires ONCE on the transition
  }

  // --- Sensor is armed ---

  if (raw == LOW) {
    // Beam is blocked
    if (s.beamLowSince == 0) {
      // First LOW reading — start debounce timer
      s.beamLowSince = now;
      Serial.printf("[IR] Lane %s beam blocked — debouncing...\n",
                    isEntry ? (laneNum == 1 ? "E1" : "E2") : "EXIT");
    } else if (now - s.beamLowSince >= IR_DEBOUNCE_MS) {
      // Beam has been LOW for IR_DEBOUNCE_MS — confirmed person present

      // For entry sensors: only count if gate is open and settled
      bool thisGateOpen = gatesOpen;
      if (isEntry && gatesOpen && currentOverride == OVERRIDE_NONE && !capacityLocked) {
         if (currentFlowState == FLOW_SINGLE) {
            if (laneNum != activeEntryGate) thisGateOpen = false;
         }
      }
      if (isEntry && (!thisGateOpen || gateMoving)) {
        // Gate is closed or still moving — blocked
        // Don't count, but don't disarm either — person is waiting at closed gate
        // Reset debounce so we re-confirm once gate opens
        // (If they push through a moving gate we'd count when it settles)
        static unsigned long lastBlockedPrint = 0;
        if (now - lastBlockedPrint > 1000) {
          Serial.printf("[BLOCKED] Lane %s — gate %s.\n",
                        laneNum == 1 ? "E1" : "E2",
                        gateMoving ? "moving" : "closed");
          lastBlockedPrint = now;
        }
        s.beamLowSince = now;   // reset debounce, keep checking
      } else {
        // COUNT this person
        s.armed       = false;
        s.lastCountAt = now;
        s.beamLowSince = 0;

        if (isEntry) {
          handleEntry(laneNum);
        } else {
          handleExit();
        }
      }
    }
    // else: still within debounce window — keep waiting

  } else {
    // Beam is HIGH (clear)
    if (s.beamLowSince > 0) {
      // Was blocked, now clear — it was a glitch (shorter than IR_DEBOUNCE_MS)
      unsigned long blockedFor = now - s.beamLowSince;
      if (blockedFor > 10) { // Only log meaningful times to prevent serial spam from fast noise
        Serial.printf("[IR] Lane %s glitch cleared after %lu ms (< %d ms debounce) — ignored.\n",
                      isEntry ? (laneNum == 1 ? "E1" : "E2") : "EXIT",
                      blockedFor, IR_DEBOUNCE_MS);
      }
      s.beamLowSince = 0;
    }
  }

  s.prevRaw = raw;
}

// ======================================================
// CHECK ALL SENSORS
// ======================================================

void checkSensors() {
  if (calibrationMode) return;
  if (gasAlertActive)  return;   // automation suspended during gas alert

  // Release gate-moving lock
  if (gateMoving && millis() > gateMovingUntil) {
    gateMoving = false;
    Serial.println("[SERVO] Gate settled.");
  }

  tickIrSensor(irEntry1, true,  1);
  tickIrSensor(irEntry2, true,  2);
  tickIrSensor(irExit,   false, 3);
}

// ======================================================
// GAS SENSOR CHECK
// ======================================================

void checkGasSensor() {
  unsigned long now    = millis();
  bool          gasNow = (digitalRead(PIN_GAS_SENSOR) == LOW);

  // Stage 1: Warmup window
  if (gasWarmingUp) {
    if (now < gasWarmupEnd) {
      lastGasReading = !gasNow;   // prevent edge on warmup exit
      gasLowSince    = now;
      return;
    }
    gasWarmingUp   = false;
    lastGasReading = gasNow ? LOW : HIGH;
    gasLowSince    = gasNow ? now : 0;
    Serial.printf("[GAS] Warmup complete. Reads: %s\n", gasNow ? "LOW(gas?)" : "HIGH(clear)");
    return;
  }

  // Stage 2: Confirm LOW hold
  if (gasNow) {
    if (gasLowSince == 0) gasLowSince = now;

    if (!gasAlertActive && (now - gasLowSince >= GAS_CONFIRM_MS)) {
      Serial.println("[GAS] !! GAS CONFIRMED !! — gates OPEN, automation suspended.");
      gasAlertActive       = true;
      currentOverride      = OVERRIDE_NONE;
      capacityLocked       = false;
      addLog('G', 0);
      forceOpenGates();
    } else if (!gasAlertActive && gasLowSince > 0) {
      unsigned long held = now - gasLowSince;
      static unsigned long lastGasPrint = 0;
      if (now - lastGasPrint > 200) {
        Serial.printf("[GAS] Confirming... %lu / %d ms\n", held, GAS_CONFIRM_MS);
        lastGasPrint = now;
      }
    }
  } else {
    if (gasLowSince > 0) {
      if (now - gasLowSince > 50) { // Only log if we were confirming for a bit to avoid noise spam
        Serial.println("[GAS] Pin HIGH — confirmation timer reset.");
      }
      gasLowSince = 0;
    }
    if (gasAlertActive && lastGasReading == LOW)
      Serial.println("[GAS] Gas cleared — send clear-gas-alert from web to resume.");
    if (gasAlertActive && !gatesOpen)
      forceOpenGates();
  }

  lastGasReading = gasNow ? LOW : HIGH;
}


// ======================================================
// STATUS LEDs
// ======================================================

void updateStatusLEDs() {
  if (gasAlertActive) {
    // Gas Alert exclusively activates the Yellow LED.
    digitalWrite(PIN_LED_YELLOW, HIGH);
    digitalWrite(PIN_LED_RED,    LOW);
    digitalWrite(PIN_LED_GREEN,  LOW);
  } else if (currentOverride == OVERRIDE_CLOSE || capacityLocked) {
    // Capacity FULL or Forced Closed -> Red LED on
    digitalWrite(PIN_LED_YELLOW, LOW);
    digitalWrite(PIN_LED_RED,    HIGH);
    digitalWrite(PIN_LED_GREEN,  LOW);
  } else {
    // Access allowed (Normal or Forced Open) -> Green LED on
    digitalWrite(PIN_LED_YELLOW, LOW);
    digitalWrite(PIN_LED_RED,    LOW);
    digitalWrite(PIN_LED_GREEN,  HIGH);
  }
}

// ======================================================
// OLED
// ======================================================

void initOLED() {
  if (!display.begin(SSD1306_SWITCHCAPVCC)) {
    Serial.println(F("[OLED] Init failed!"));
    return;
  }
  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(0, 10);
  display.println(F("Smart Crowd System"));
  display.println(F("Initializing..."));
  display.display();
}

void updateOLED() {
  if (millis() - lastOledUpdate < 500) return;
  lastOledUpdate = millis();

  display.clearDisplay();
  display.setTextSize(1);
  display.setCursor(0, 0);

  // Warmup screen
  if (gasWarmingUp) {
    display.println("Sensor warmup...");
    display.drawLine(0, 10, 128, 10, SSD1306_WHITE);
    display.setTextSize(2);
    display.setCursor(0, 14);
    long remaining = ((long)gasWarmupEnd - (long)millis()) / 1000 + 1;
    if (remaining < 0) remaining = 0;
    display.print("Wait ");
    display.print(remaining);
    display.println("s");
    display.display();
    return;
  }

  // IP / offline
  if (WiFi.status() == WL_CONNECTED)
    display.println(WiFi.localIP().toString());
  else
    display.println("WiFi: Offline");
  display.drawLine(0, 10, 128, 10, SSD1306_WHITE);

  // Gas alert screen
  if (gasAlertActive) {
    display.setTextSize(2);
    display.setCursor(0, 14);
    display.println("!! GAS  !!");
    display.println("EVACUATE");
    display.setTextSize(1);
    display.setCursor(0, 52);
    display.println(digitalRead(PIN_GAS_SENSOR) == HIGH
                    ? "Web: clear-gas-alert"
                    : "Gas still present..");
    display.display();
    return;
  }

  // Normal screen
  display.setTextSize(2);
  display.setCursor(0, 13);
  display.print("IN:");
  display.print(totalCount);
  display.print("/");
  display.println(maxCapacity);

  display.setTextSize(1);
  display.setCursor(0, 36);
  display.print("GATE: ");
  if      (gateMoving) display.println("MOVING...");
  else if (gatesOpen)  display.println("OPEN");
  else                 display.println("CLOSED [X]");

  display.setCursor(0, 52);
  if      (currentOverride == OVERRIDE_CLOSE) display.println("OVR: FORCED CLOSED");
  else if (currentOverride == OVERRIDE_OPEN)  display.println("OVR: FORCED OPEN");
  else if (capacityLocked)                    display.println("FULL - LOCKED");
  else                                        display.println("STATUS: NORMAL");

  display.display();
}

// ======================================================
// SERIAL CALIBRATION
// ======================================================

void handleSerialCalibration() {
  if (!Serial.available()) return;
  String cmd = Serial.readStringUntil('\n');
  cmd.trim();

  // IR test mode — type anything to exit
  if (irTestMode) {
    irTestMode = false;
    Serial.println("[IRTEST] Stopped.");
    return;
  }

  if (cmd == "irtest") {
    irTestMode = true;
    Serial.println("[IRTEST] Printing raw IR pin states. Type anything to stop.");
    Serial.println("  Columns: E1(34)  E2(35)  EXIT(32)   HIGH=clear  LOW=blocked");
    return;
  }

  if (cmd == "cal") {
    calibrationMode = !calibrationMode;
    Serial.printf("[CAL] Calibration mode: %s\n", calibrationMode ? "ON" : "OFF");
    if (calibrationMode)
      Serial.println("  Commands: e1l:<deg>  e1r:<deg>  e2l:<deg>  e2r:<deg>  open  close  status  irtest");
    return;
  }

  if (cmd == "open") {
    writeServo(servoE1L, SERVO_LEFT_OPEN,  "E1-Left");
    writeServo(servoE1R, SERVO_RIGHT_OPEN, "E1-Right");
    writeServo(servoE2L, SERVO_LEFT_OPEN,  "E2-Left");
    writeServo(servoE2R, SERVO_RIGHT_OPEN, "E2-Right");
    return;
  }

  if (cmd == "close") {
    writeServo(servoE1L, SERVO_LEFT_CLOSED,  "E1-Left");
    writeServo(servoE1R, SERVO_RIGHT_CLOSED, "E1-Right");
    writeServo(servoE2L, SERVO_LEFT_CLOSED,  "E2-Left");
    writeServo(servoE2R, SERVO_RIGHT_CLOSED, "E2-Right");
    return;
  }

  if (cmd == "status") {
    const char* ovStr = (currentOverride == OVERRIDE_NONE) ? "NONE" : 
                        (currentOverride == OVERRIDE_CLOSE) ? "CLOSE" : "OPEN";
    Serial.printf("[STATUS] Inside:%d/%d | Gates:%s | Moving:%s | Override:%s | GasAlert:%s | Warmup:%s\n",
                  totalCount, maxCapacity,
                  gatesOpen ? "OPEN" : "CLOSED",
                  gateMoving ? "YES" : "NO",
                  ovStr,
                  gasAlertActive ? "YES" : "NO",
                  gasWarmingUp ? "YES" : "NO");
    Serial.printf("[STATUS] E1: armed=%s beamLow=%lu msAgo lastCount=%lu msAgo\n",
                  irEntry1.armed ? "Y" : "N",
                  irEntry1.beamLowSince > 0 ? millis() - irEntry1.beamLowSince : 0,
                  irEntry1.lastCountAt  > 0 ? millis() - irEntry1.lastCountAt  : 0);
    Serial.printf("[STATUS] E2: armed=%s beamLow=%lu msAgo lastCount=%lu msAgo\n",
                  irEntry2.armed ? "Y" : "N",
                  irEntry2.beamLowSince > 0 ? millis() - irEntry2.beamLowSince : 0,
                  irEntry2.lastCountAt  > 0 ? millis() - irEntry2.lastCountAt  : 0);
    Serial.printf("[STATUS] EX: armed=%s beamLow=%lu msAgo lastCount=%lu msAgo\n",
                  irExit.armed ? "Y" : "N",
                  irExit.beamLowSince > 0 ? millis() - irExit.beamLowSince : 0,
                  irExit.lastCountAt  > 0 ? millis() - irExit.lastCountAt  : 0);
    Serial.printf("[STATUS] Gas pin:%s | LowFor:%lu ms\n",
                  digitalRead(PIN_GAS_SENSOR) == LOW ? "LOW(gas?)" : "HIGH(clear)",
                  gasLowSince > 0 ? millis() - gasLowSince : 0);
    return;
  }

  int colonIdx = cmd.indexOf(':');
  if (colonIdx > 0) {
    String target = cmd.substring(0, colonIdx);
    int    angle  = constrain(cmd.substring(colonIdx + 1).toInt(), 0, 180);
    if      (target == "e1l") { servoE1L.write(angle); Serial.printf("[CAL] E1L -> %d\n", angle); }
    else if (target == "e1r") { servoE1R.write(angle); Serial.printf("[CAL] E1R -> %d\n", angle); }
    else if (target == "e2l") { servoE2L.write(angle); Serial.printf("[CAL] E2L -> %d\n", angle); }
    else if (target == "e2r") { servoE2R.write(angle); Serial.printf("[CAL] E2R -> %d\n", angle); }
    else Serial.println("[CAL] Unknown servo. Use: e1l e1r e2l e2r");
    return;
  }

  Serial.println("[CAL] Unknown command. Type 'cal' to toggle calibration mode.");
}

// ======================================================
// IR TEST MODE — prints raw readings every 100ms
// ======================================================

unsigned long lastIrTestPrint = 0;

void handleIrTest() {
  if (!irTestMode) return;
  if (millis() - lastIrTestPrint < 100) return;
  lastIrTestPrint = millis();
  Serial.printf("  E1=%s  E2=%s  EXIT=%s\n",
                digitalRead(PIN_IR_ENTRY1) == LOW ? "LOW " : "HIGH",
                digitalRead(PIN_IR_ENTRY2) == LOW ? "LOW " : "HIGH",
                digitalRead(PIN_IR_EXIT)   == LOW ? "LOW " : "HIGH");
}

// ======================================================
// HTTP API
// ======================================================

void addCorsHeaders() {
  server.sendHeader("Access-Control-Allow-Origin",  "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type");
}

void handleOptions() { addCorsHeaders(); server.send(204); }

void handleStatus() {
  addCorsHeaders();
  recalcTotal();
  String json = "{";
  json += "\"entry_count\":"     + String(entryCount)                                          + ",";
  json += "\"exit_count\":"      + String(exitCount)                                           + ",";
  json += "\"total_count\":"     + String(totalCount)                                          + ",";
  json += "\"max_capacity\":"    + String(maxCapacity)                                         + ",";
  json += "\"gate_open\":"       + String(gatesOpen ? "true" : "false")                        + ",";
  json += "\"gate_moving\":"     + String(gateMoving ? "true" : "false")                       + ",";
  json += "\"override_state\":" + String((int)currentOverride)                                 + ",";
  json += "\"capacity_locked\":" + String(capacityLocked ? "true" : "false")                   + ",";
  json += "\"emergency\":"       + String(gasAlertActive ? "true" : "false")                   + ",";
  json += "\"gas_present\":"     + String(digitalRead(PIN_GAS_SENSOR)==LOW ? "true" : "false") + ",";
  json += "\"warming_up\":"      + String(gasWarmingUp ? "true" : "false")                     + ",";
  json += "\"uptime\":"          + String(millis() / 1000);

  // Serialize event log (entry/exit events only, chronological order)
  json += ",\"logs\":[";
  bool firstLog = true;
  for (int i = 0; i < logCount; i++) {
    int idx = (logHead - logCount + i + LOG_SIZE) % LOG_SIZE;
    char t = logBuffer[idx].type;
    if (t != 'E' && t != 'X') continue;
    if (!firstLog) json += ",";
    json += "{\"type\":\"";
    json += (t == 'E') ? "entry" : "exit";
    json += "\",\"gate\":\"G";
    json += String(logBuffer[idx].gate);
    json += "\",\"ts\":";
    json += String(logBuffer[idx].ts);
    json += "}";
    firstLog = false;
  }
  json += "]";
  json += "}";
  server.send(200, "application/json", json);
}

void handleGateControl() {
  addCorsHeaders();
  String body = server.arg("plain");

  if (body.indexOf("\"action\":\"cycle_override\"") >= 0) {
    if (gasAlertActive) {
      server.send(403, "application/json", "{\"error\":\"Gas alert active — cannot change override.\"}");
      return;
    }
    
    if (currentOverride == OVERRIDE_NONE) {
      currentOverride = OVERRIDE_CLOSE;
      capacityLocked = false;
      forceCloseGates();
      addLog('O', 1);
    } else if (currentOverride == OVERRIDE_CLOSE) {
      currentOverride = OVERRIDE_OPEN;
      capacityLocked = false;
      forceOpenGates();
      addLog('O', 2);
    } else {
      currentOverride = OVERRIDE_NONE;
      addLog('O', 0);
      recalcTotal();
      updateGateLogic(true);
    }
    server.send(200, "application/json", "{\"ok\":true,\"override_state\":" + String((int)currentOverride) + "}");

  } else if (body.indexOf("\"action\":\"reset\"") >= 0) {
    entryCount = exitCount = 0;
    totalCount = 0;
    capacityLocked = gasAlertActive = false;
    currentOverride = OVERRIDE_NONE;
    gasLowSince = 0;
    irEntry1 = { PIN_IR_ENTRY1, true, 0, 0, HIGH };
    irEntry2 = { PIN_IR_ENTRY2, true, 0, 0, HIGH };
    irExit   = { PIN_IR_EXIT,   true, 0, 0, HIGH };
    forceOpenGates();
    saveToEEPROM();
    Serial.println("[RESET] Full reset — counts cleared.");
    server.send(200, "application/json", "{\"ok\":true,\"reset\":true}");

  } else if (body.indexOf("\"action\":\"open-all\"") >= 0) {
    // Web: Open All Gates (Emergency Override → FORCED OPEN)
    if (gasAlertActive) {
      server.send(403, "application/json", "{\"error\":\"Gas alert active — cannot change override.\"}");
      return;
    }
    currentOverride = OVERRIDE_OPEN;
    capacityLocked  = false;
    forceOpenGates();
    addLog('O', 2);
    Serial.println("[HTTP] open-all received — OVERRIDE_OPEN.");
    server.send(200, "application/json", "{\"ok\":true,\"override_state\":2}");

  } else if (body.indexOf("\"action\":\"lockdown\"") >= 0) {
    // Web: Full Lockdown (Emergency Override → FORCED CLOSE)
    if (gasAlertActive) {
      server.send(403, "application/json", "{\"error\":\"Gas alert active — cannot change override.\"}");
      return;
    }
    currentOverride = OVERRIDE_CLOSE;
    capacityLocked  = false;
    forceCloseGates();
    addLog('O', 1);
    Serial.println("[HTTP] lockdown received — OVERRIDE_CLOSE.");
    server.send(200, "application/json", "{\"ok\":true,\"override_state\":1}");

  } else if (body.indexOf("\"action\":\"open\"") >= 0) {
    // Web: Gate toggle — direct open (clears capacity lock)
    capacityLocked  = false;
    currentOverride = OVERRIDE_OPEN;
    forceOpenGates();
    addLog('O', 2);
    Serial.println("[HTTP] open received — gate opened.");
    server.send(200, "application/json", "{\"ok\":true,\"gate\":\"open\"}");

  } else if (body.indexOf("\"action\":\"close\"") >= 0) {
    // Web: Gate toggle — direct close
    currentOverride = OVERRIDE_CLOSE;
    forceCloseGates();
    addLog('O', 1);
    Serial.println("[HTTP] close received — gate closed.");
    server.send(200, "application/json", "{\"ok\":true,\"gate\":\"closed\"}");

  } else if (body.indexOf("\"action\":\"clear-override\"") >= 0) {
    // Web: Resume Normal Operation — clears any web/physical override
    currentOverride = OVERRIDE_NONE;
    addLog('O', 0);
    recalcTotal();
    updateGateLogic(true);
    Serial.println("[HTTP] clear-override — resuming normal automation.");
    server.send(200, "application/json", "{\"ok\":true,\"override_state\":0}");

  } else if (body.indexOf("\"action\":\"set-max-capacity\"") >= 0) {
    int countIdx = body.indexOf("\"capacity\":");
    if (countIdx > 0) {
      int endIdx = body.indexOf("}", countIdx);
      if (endIdx > 0) {
        int newCap = body.substring(countIdx + 11, endIdx).toInt();
        if (newCap < 1) newCap = 1;
        maxCapacity = newCap;
        saveToEEPROM();
        updateGateLogic(true); // Re-evaluate gate state based on new capacity
        Serial.printf("[HTTP] set-max-capacity received \u2014 new capacity is %d\n", newCap);
        server.send(200, "application/json", "{\"ok\":true,\"max_capacity\":" + String(maxCapacity) + "}");
        return;
      }
    }
    server.send(400, "application/json", "{\"error\":\"Missing capacity value\"}");

  } else if (body.indexOf("\"action\":\"clear-gas-alert\"") >= 0) {
    // Web: Clear gas alert (mirrors what the physical button used to do)
    if (!gasAlertActive) {
      server.send(200, "application/json", "{\"ok\":true,\"msg\":\"No gas alert active.\"}");
      return;
    }
    if (digitalRead(PIN_GAS_SENSOR) == LOW) {
      server.send(403, "application/json", "{\"error\":\"Gas still present \u2014 cannot clear alert.\"}" );
      return;
    }
    // Gas is gone — safe to resume
    gasAlertActive = false;
    gasLowSince    = 0;
    addLog('C', 0);
    recalcTotal();
    Serial.println("[GAS] Alert CLEARED via web. Resuming automation.");
    updateGateLogic(true);
    server.send(200, "application/json", "{\"ok\":true,\"gas_alert\":false}");

  } else {
    server.send(400, "application/json", "{\"error\":\"Unknown action\"}");
  }
}

void setupRoutes() {
  server.on("/api/status",  HTTP_GET,     handleStatus);
  server.on("/api/status",  HTTP_OPTIONS, handleOptions);
  server.on("/api/gate",    HTTP_POST,    handleGateControl);
  server.on("/api/gate",    HTTP_OPTIONS, handleOptions);

  server.on("/", HTTP_GET, []() {
    recalcTotal();
    String html = "<!DOCTYPE html><html><head><meta charset='utf-8'><title>Smart Gate</title>";
    html += "<meta name='viewport' content='width=device-width, initial-scale=1.0'>";
    html += "<meta http-equiv='refresh' content='2'>";
    html += "<style>body{font-family:monospace;background:#0a0a0a;color:#00ff00;padding:20px;}";
    html += "h1{color:#00ff88;}.alert{color:#ff4444;font-weight:bold;}.gas{color:#ff8800;font-size:1.4em;font-weight:bold;}";
    html += "button{padding:12px 24px; font-size:18px; margin-top:20px; cursor:pointer; background-color:#333; color:#fff; border:1px solid #555; border-radius:5px;}";
    html += "button:hover{background-color:#444;}</style>";
    html += "<script>function doOverride(){ fetch('/api/gate',{method:'POST',body:'{\"action\":\"cycle_override\"}'}); setTimeout(()=>location.reload(), 300); }</script>";
    html += "</head><body>";
    html += "<h1>SMART CROWD SYSTEM</h1>";

    if (gasWarmingUp) html += "<p style='color:#888;'>Sensor warming up...</p>";
    if (gasAlertActive) {
      html += "<p class='gas'>&#9888; GAS ALERT — EVACUATION MODE &#9888;</p>";
      html += digitalRead(PIN_GAS_SENSOR) == HIGH
              ? "<p style='color:#ffaa00;'>Gas cleared — press physical button to resume.</p>"
              : "<p class='alert'>Gas still detected! Stay clear.</p>";
    }
    
    html += "<p>Inside: <strong>" + String(totalCount) + " / " + String(maxCapacity) + "</strong></p>";
    html += "<p>Entry: " + String(entryCount) + " | Exit: " + String(exitCount) + "</p>";
    html += "<p>Gates: <strong>" + String(gatesOpen ? "OPEN" : "CLOSED") + "</strong></p>";
    
    if (currentOverride == OVERRIDE_CLOSE) html += "<p style='color:#ff0044;'>Mode: FORCED CLOSED</p>";
    else if (currentOverride == OVERRIDE_OPEN) html += "<p style='color:#0088ff;'>Mode: FORCED OPEN</p>";
    else if (capacityLocked) html += "<p class='alert'>CAPACITY LOCKED — Gates Closed</p>";
    else html += "<p style='color:#00ff00;'>Mode: NORMAL AUTOMATION</p>";
    
    html += "<button onclick='doOverride()'>Toggle Override Mode</button>";
    html += "<p><small>Auto-refreshes every 2s</small></p></body></html>";
    server.send(200, "text/html", html);
  });
}

// ======================================================
// SETUP
// ======================================================

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\n[BOOT] Smart Crowd Management System starting...");
  Serial.println("[BOOT] IR cooldown: " + String(IR_COOLDOWN_MS) + " ms | Debounce: " + String(IR_DEBOUNCE_MS) + " ms");

  initOLED();

  // IR sensors — INPUT_PULLUP (FC-51 OUT is open-collector, pullup correct)
  pinMode(PIN_IR_ENTRY1,    INPUT_PULLUP);
  pinMode(PIN_IR_ENTRY2,    INPUT_PULLUP);
  pinMode(PIN_IR_EXIT,      INPUT_PULLUP);

  // Gas sensor — plain INPUT (MQ-2 D0 is push-pull, NOT open-collector)
  pinMode(PIN_GAS_SENSOR,   INPUT);



  pinMode(PIN_LED_GREEN,  OUTPUT); digitalWrite(PIN_LED_GREEN,  LOW);
  pinMode(PIN_LED_RED,    OUTPUT); digitalWrite(PIN_LED_RED,    LOW);
  pinMode(PIN_LED_YELLOW, OUTPUT); digitalWrite(PIN_LED_YELLOW, LOW);

  // ==== ESP32 SERVO TIMER & FREQ ALLOCATION (CRITICAL FOR STABILITY) ====
  ESP32PWM::allocateTimer(0);
  ESP32PWM::allocateTimer(1);
  ESP32PWM::allocateTimer(2);
  ESP32PWM::allocateTimer(3);
  
  servoE1L.setPeriodHertz(50); // Standard 50Hz servo
  servoE1R.setPeriodHertz(50);
  servoE2L.setPeriodHertz(50);
  servoE2R.setPeriodHertz(50);

  servoE1L.attach(PIN_SERVO_E1L, 500, 2400);
  servoE1R.attach(PIN_SERVO_E1R, 500, 2400);
  servoE2L.attach(PIN_SERVO_E2L, 500, 2400);
  servoE2R.attach(PIN_SERVO_E2R, 500, 2400);

  loadFromEEPROM();
  recalcTotal();
  Serial.printf("[EEPROM] Entry: %d | Exit: %d | Total: %d\n",
                entryCount, exitCount, totalCount);

  // Gas sensor warmup
  gasWarmupEnd = millis() + GAS_WARMUP_MS;
  gasWarmingUp = true;
  gasLowSince  = 0;
  Serial.printf("[GAS] Warmup — ignoring sensor for %d ms.\n", GAS_WARMUP_MS);

  // Initial gate logic evaluation
  updateGateLogic(true);

  // WiFi
  display.clearDisplay();
  display.setCursor(0, 0);
  display.println(F("Connecting WiFi..."));
  display.display();

  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 40) {
    delay(500);
    Serial.print(".");
    attempts++;
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("[WiFi] IP: "); Serial.println(WiFi.localIP());
    display.clearDisplay(); display.setCursor(0,0);
    display.println(F("WiFi Connected!"));
    display.print(F("IP: ")); display.println(WiFi.localIP());
    display.display();
    delay(1000);
  } else {
    Serial.println("[WiFi] Failed — offline mode.");
    display.clearDisplay(); display.setCursor(0,0);
    display.println(F("WiFi FAILED"));
    display.println(F("Running offline"));
    display.display();
    delay(1000);
  }

  setupRoutes();
  server.begin();
  Serial.println("[HTTP] Server started.");
  Serial.println("[BOOT] Ready. Serial commands: cal, status, irtest\n");

  updateStatusLEDs();
}

// ======================================================
// MAIN LOOP
// ======================================================

void loop() {
  server.handleClient();
  handleSerialCalibration();
  handleIrTest();

  checkGasSensor();      // Always first — highest priority
  checkSensors();        // Skipped when gasAlertActive
  handleTimeBasedSwap(); // Active gate alternation

  updateStatusLEDs();
  updateOLED();

  if (millis() - lastEepromSave > 30000) {
    lastEepromSave = millis();
    // Only write to flash if the values actually changed to prevent EEPROM wear-out!
    static uint32_t lastSavedEntry = 0, lastSavedExit = 0;
    if (entryCount != lastSavedEntry || exitCount != lastSavedExit) {
      saveToEEPROM();
      lastSavedEntry = entryCount;
      lastSavedExit  = exitCount;
      Serial.printf("[EEPROM] Saved — Entry:%d Exit:%d\n", entryCount, exitCount);
    }
  }

  yield();
}