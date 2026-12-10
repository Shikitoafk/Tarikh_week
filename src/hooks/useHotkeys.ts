import { useEffect } from 'react';

export interface HotkeyHandlers {
  enabled: boolean;
  onToggleTimer?: () => void;
  onResetTimer?: () => void;
  onToggleAnswer?: () => void;
  onAwardTeamIndex?: (index: number) => void;
  onFinishNoPoints?: () => void;
  onUndo?: () => void;
  onToggleHostPanel?: () => void;
  onToggleFullscreen?: () => void;
  onToggleSound?: () => void;
  onEscape?: () => void;
}

export function useHotkeys(handlers: HotkeyHandlers): void {
  useEffect(() => {
    if (!handlers.enabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName.toLowerCase();
        if (
          tag === 'input' ||
          tag === 'textarea' ||
          tag === 'select' ||
          target.isContentEditable ||
          ((event.key === 'Enter' || event.key === ' ') && target.closest('button, a[href]'))
        ) {
          return;
        }
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        handlers.onUndo?.();
        return;
      }

      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      switch (event.key) {
        case ' ':
          event.preventDefault();
          handlers.onToggleTimer?.();
          break;
        case 'r':
        case 'R':
          event.preventDefault();
          handlers.onResetTimer?.();
          break;
        case 'Enter':
        case 'a':
        case 'A':
          event.preventDefault();
          handlers.onToggleAnswer?.();
          break;
        case '1':
        case '2':
        case '3':
        case '4':
        case '5':
        case '6': {
          const index = Number(event.key) - 1;
          handlers.onAwardTeamIndex?.(index);
          break;
        }
        case '0':
        case 'x':
        case 'X':
          event.preventDefault();
          handlers.onFinishNoPoints?.();
          break;
        case 'h':
        case 'H':
          event.preventDefault();
          handlers.onToggleHostPanel?.();
          break;
        case 'f':
        case 'F':
          event.preventDefault();
          handlers.onToggleFullscreen?.();
          break;
        case 'm':
        case 'M':
          event.preventDefault();
          handlers.onToggleSound?.();
          break;
        case 'Escape':
          handlers.onEscape?.();
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handlers]);
}
