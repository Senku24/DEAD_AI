import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { MusicToggle } from '@/components/ui/MusicToggle';
import { useGame } from '@/lib/game-store';
import { useSettings } from '@/lib/settings-store';
import { DialogueMessage } from './DialogueMessage';

beforeEach(() => {
  useSettings.setState({ musicMuted: false });
  useGame.setState({
    state: {
      clues: [
        {
          id: 'clue_medical_window',
          title: 'Medical window',
          description: 'd',
          sourceCharacterId: 'soren',
          annotation: '',
          image: null,
          alwaysAvailable: false,
          discoveredAt: null,
        },
      ],
    } as never,
  });
});

describe('DialogueMessage', () => {
  it('shows evidence presented with a question in the transcript', () => {
    render(
      <ul>
        <DialogueMessage
          message={{
            id: 'u1',
            role: 'USER',
            content: 'Explain this.',
            createdAt: new Date().toISOString(),
            mode: 'TEXT',
            presentedClueIds: ['clue_medical_window'],
          }}
          speaker="Jonah"
          reducedMotion
        />
      </ul>,
    );
    const list = screen.getByRole('list', { name: 'Evidence presented' });
    expect(list).toHaveTextContent('Medical window');
    expect(screen.getByText('Explain this.')).toBeInTheDocument();
  });
});

describe('MusicToggle', () => {
  it('toggles the persisted music mute setting', () => {
    render(<MusicToggle />);
    fireEvent.click(screen.getByRole('button', { name: 'Mute background music' }));
    expect(useSettings.getState().musicMuted).toBe(true);
    expect(screen.getByRole('button', { name: 'Unmute background music' })).toHaveAttribute('aria-pressed', 'true');
  });
});
