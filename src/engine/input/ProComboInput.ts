import type { ControlStyle, TrickId } from '../types';

export interface ProInputResult {
  action: 'trigger' | 'pending' | 'stumble' | 'hint' | 'none';
  trickId?: TrickId;
  scoreMult?: number;
  promptText?: string;
  hintMessage?: string;
}

interface PendingStep {
  targetTrick: TrickId;
  nextCodes: string[];
  stepIndex: number; // 1-based completed steps
  totalSteps: number;
  label: string;
  expiresAt: number;
  duration: number;
  requireSteerSign?: number; // optional preferred carve sign
}

/**
 * V4.0 Dual-Style Trick Input Processor:
 * - Arcade Mode ('arcade'): Effortless 1-key triggers for pure speed & flow thrill!
 * - Pro Mode ('pro'): Multi-key chords & alternating footwork rhythm steps for Cross Step,
 *   Peter Pan, Bigspin, Koi Flip, & Flips -> 1.6x score multiplier + golden glow when nailed,
 *   stumbles or hint prompts if mashing bare single keys!
 */
export class ProComboInput {
  public style: ControlStyle = 'arcade';
  private pending: PendingStep | null = null;
  private now = 0;

  public reset(): void {
    this.pending = null;
  }

  public update(dt: number): { promptText: string; promptProgress: number } {
    this.now += dt;
    if (!this.pending) {
      return { promptText: '', promptProgress: 0 };
    }
    const left = this.pending.expiresAt - this.now;
    if (left <= 0) {
      this.pending = null;
      return { promptText: '', promptProgress: 0 };
    }
    return {
      promptText: this.pending.label,
      promptProgress: Math.max(0, Math.min(1, left / this.pending.duration)),
    };
  }

  /**
   * Processes a trick keypress with full awareness of currently held keys (WASD / Space / J / K / L).
   */
  public handleKey(
    code: string,
    heldKeys: Set<string>,
    isAirborne: boolean
  ): ProInputResult {
    // Arcade mode -> classic instant 1-key flow!
    if (this.style === 'arcade') {
      const mapped = this.mapSingleKey(code);
      return mapped ? { action: 'trigger', trickId: mapped, scoreMult: 1.0 } : { action: 'none' };
    }

    // === PRO MODE: Authentic multi-key chords & alternating step rhythm! ===
    const leftHeld = heldKeys.has('KeyA') || heldKeys.has('ArrowLeft');
    const rightHeld = heldKeys.has('KeyD') || heldKeys.has('ArrowRight');
    const carving = leftHeld || rightHeld;
    const upHeld = heldKeys.has('KeyW') || heldKeys.has('ArrowUp');
    const downHeld = heldKeys.has('KeyS') || heldKeys.has('ArrowDown');
    const spaceHeld = heldKeys.has('Space');

    // 1. Check simultaneous J+K chord while carving -> Instant PRO BIGSPIN 360!
    if (
      (code === 'KeyK' && heldKeys.has('KeyJ')) ||
      (code === 'KeyJ' && heldKeys.has('KeyK'))
    ) {
      if (carving || downHeld) {
        this.pending = null;
        return { action: 'trigger', trickId: 'bigspin', scoreMult: 1.7 };
      }
    }

    // 2. Check simultaneous K+L chord -> PRO MOONWALK 360!
    if (
      (code === 'KeyL' && heldKeys.has('KeyK')) ||
      (code === 'KeyK' && heldKeys.has('KeyL'))
    ) {
      this.pending = null;
      return { action: 'trigger', trickId: 'moonwalk_360', scoreMult: 1.65 };
    }

    // 3. Advance an active multi-step rhythm sequence!
    if (this.pending && this.now <= this.pending.expiresAt) {
      const p = this.pending;
      if (p.nextCodes.includes(code)) {
        // Branching transitions from step 1 of J:
        // J -> K = Cross Step | J -> H = Look Back | J -> B = Bigspin!
        if (p.stepIndex === 1 && p.targetTrick === 'cross_step') {
          if (code === 'KeyH') {
            this.pending = null;
            return { action: 'trigger', trickId: 'look_back', scoreMult: 1.6 };
          }
          if (code === 'KeyB') {
            this.pending = null;
            return { action: 'trigger', trickId: 'bigspin', scoreMult: 1.7 };
          }
          if (code === 'KeyK') {
            // Check if player wants Walk the Dog (next N) OR completes Cross Step immediately!
            this.pending = {
              targetTrick: 'walk_the_dog',
              nextCodes: ['KeyN'],
              stepIndex: 2,
              totalSteps: 3,
              label: '[J ✓ → K ✓] 交叉步完成! (续按 N 变遛狗步)',
              expiresAt: this.now + 0.62,
              duration: 0.62,
            };
            return { action: 'trigger', trickId: 'cross_step', scoreMult: 1.6 };
          }
        }

        if (p.targetTrick === 'walk_the_dog' && code === 'KeyN') {
          this.pending = null;
          return { action: 'trigger', trickId: 'walk_the_dog', scoreMult: 1.65 };
        }

        if (p.targetTrick === 'peter_pan') {
          if (p.stepIndex === 1 && code === 'KeyJ') {
            this.pending = {
              targetTrick: 'peter_pan',
              nextCodes: ['KeyK'],
              stepIndex: 2,
              totalSteps: 3,
              label: '[K ✓ → J ✓] → 按 K 完成彼得潘!',
              expiresAt: this.now + 0.85,
              duration: 0.85,
            };
            return { action: 'pending', promptText: this.pending.label };
          }
          if (p.stepIndex === 2 && code === 'KeyK') {
            this.pending = null;
            return { action: 'trigger', trickId: 'peter_pan', scoreMult: 1.65 };
          }
        }

        if (p.targetTrick === 'pirouette' && code === 'KeyU') {
          this.pending = null;
          return { action: 'trigger', trickId: 'pirouette', scoreMult: 1.6 };
        }
      }
    }

    // 4. Start new multi-step sequences or check multi-key chords!
    switch (code) {
      case 'KeyJ':
      case 'Digit1': {
        this.pending = {
          targetTrick: 'cross_step',
          nextCodes: ['KeyK', 'KeyH', 'KeyB'],
          stepIndex: 1,
          totalSteps: 2,
          label: '[前脚跨步 J ✓] → 接 K 交叉步 / H 回眸 / B 大旋板',
          expiresAt: this.now + 0.92,
          duration: 0.92,
        };
        return { action: 'pending', promptText: this.pending.label };
      }

      case 'KeyK':
      case 'Digit2': {
        this.pending = {
          targetTrick: 'peter_pan',
          nextCodes: ['KeyJ'],
          stepIndex: 1,
          totalSteps: 3,
          label: '[左刃起势 K ✓] → 按 J → K 搓出彼得潘',
          expiresAt: this.now + 0.9,
          duration: 0.9,
        };
        return { action: 'pending', promptText: this.pending.label };
      }

      case 'KeyL':
      case 'Digit3': {
        if (!carving && !isAirborne) {
          return {
            action: 'hint',
            hintMessage: '🎯 硬核提示：需按住 A/D 压刃 + L 才可转体!',
          };
        }
        this.pending = {
          targetTrick: 'pirouette',
          nextCodes: ['KeyU'],
          stepIndex: 1,
          totalSteps: 2,
          label: '[压刃转体 L ✓] → 续按 U 接华尔兹 360!',
          expiresAt: this.now + 0.85,
          duration: 0.85,
        };
        return { action: 'trigger', trickId: 'pivot_180', scoreMult: 1.55 };
      }

      case 'KeyU':
      case 'Digit4':
        if (carving) {
          return { action: 'trigger', trickId: 'pirouette', scoreMult: 1.55 };
        }
        return { action: 'hint', hintMessage: '🎯 硬核提示：按 L → U 或压弯按 U 转圈!' };

      case 'KeyH':
      case 'Digit7':
        return { action: 'hint', hintMessage: '🎯 硬核提示：需先按 J 起步再接 H 回眸步!' };

      case 'KeyN':
      case 'Digit8':
        return { action: 'hint', hintMessage: '🎯 硬核提示：需 J → K → N 三拍搓出遛狗步!' };

      case 'KeyB':
      case 'Digit9': {
        if (carving || downHeld || isAirborne) {
          return { action: 'trigger', trickId: 'bigspin', scoreMult: 1.7 };
        }
        return {
          action: 'stumble',
          hintMessage: '⚠️ 裸按 B 旋板失误! 需 A/D+B 或 J→B 搓 Bigspin',
        };
      }

      case 'KeyY':
      case 'Digit0': {
        if (downHeld || carving) {
          return { action: 'trigger', trickId: 'moonwalk_360', scoreMult: 1.65 };
        }
        return { action: 'hint', hintMessage: '🎯 硬核提示：需 S+Y 或 K+L 搓出圆月旋板!' };
      }

      case 'KeyG': {
        if (spaceHeld || isAirborne) {
          return { action: 'trigger', trickId: 'aero_grab', scoreMult: 1.6 };
        }
        return { action: 'hint', hintMessage: '🎯 硬核提示：需 SPACE + G 同时按抓板!' };
      }

      case 'KeyF': {
        if (spaceHeld || isAirborne) {
          return { action: 'trigger', trickId: 'finger_flip', scoreMult: 1.65 };
        }
        return { action: 'stumble', hintMessage: '⚠️ 小鲤鱼需 SPACE + F 双键同时弹翻!' };
      }

      case 'KeyI':
      case 'Digit5': {
        if (spaceHeld || isAirborne) {
          return { action: 'trigger', trickId: 'tiger_claw', scoreMult: 1.65 };
        }
        return { action: 'hint', hintMessage: '🎯 硬核提示：需 SPACE + I 同时按虎爪抓板!' };
      }

      case 'KeyP':
      case 'KeyO':
      case 'Digit6': {
        if (carving) {
          return { action: 'trigger', trickId: 'ghostride_kickflip', scoreMult: 1.65 };
        }
        return { action: 'hint', hintMessage: '🎯 硬核提示：需按住 A/D + P 侧跳鬼步踢翻!' };
      }

      case 'KeyV': {
        if (upHeld || isAirborne) {
          return { action: 'trigger', trickId: 'frontflip', scoreMult: 1.7 };
        }
        return { action: 'stumble', hintMessage: '⚠️ 硬核前空翻需按住 W 前倾 + V 起跳!' };
      }

      case 'KeyX': {
        if (downHeld || isAirborne) {
          return { action: 'trigger', trickId: 'backflip', scoreMult: 1.7 };
        }
        return { action: 'stumble', hintMessage: '⚠️ 硬核后空翻需按住 S 拉尾 + X 起跳!' };
      }

      default:
        return { action: 'none' };
    }
  }

  private mapSingleKey(code: string): TrickId | null {
    switch (code) {
      case 'KeyJ':
      case 'Digit1':
        return 'cross_step';
      case 'KeyH':
      case 'Digit7':
        return 'look_back';
      case 'KeyK':
      case 'Digit2':
        return 'peter_pan';
      case 'KeyN':
      case 'Digit8':
        return 'walk_the_dog';
      case 'KeyL':
      case 'Digit3':
        return 'pivot_180';
      case 'KeyU':
      case 'Digit4':
        return 'pirouette';
      case 'KeyB':
      case 'Digit9':
        return 'bigspin';
      case 'KeyY':
      case 'Digit0':
        return 'moonwalk_360';
      case 'KeyG':
        return 'aero_grab';
      case 'KeyF':
        return 'finger_flip';
      case 'KeyI':
      case 'Digit5':
        return 'tiger_claw';
      case 'KeyP':
      case 'KeyO':
      case 'Digit6':
        return 'ghostride_kickflip';
      case 'KeyV':
        return 'frontflip';
      case 'KeyX':
        return 'backflip';
      default:
        return null;
    }
  }
}
