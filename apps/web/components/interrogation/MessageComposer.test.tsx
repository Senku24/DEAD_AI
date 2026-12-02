import { fireEvent, render, screen } from '@testing-library/react';
import { COPY } from '@dead-air/shared';
import { describe, expect, it, vi } from 'vitest';
import { MessageComposer } from './MessageComposer';

function setup(value = 'Where were you?') {
  const onSubmit = vi.fn();
  const onChange = vi.fn();
  render(
    <MessageComposer
      value={value}
      onChange={onChange}
      onSubmit={onSubmit}
      attachedClues={[]}
      onDetachClue={() => undefined}
    />,
  );
  return { onSubmit, onChange, textarea: screen.getByPlaceholderText(COPY.composerPlaceholder) };
}

describe('MessageComposer', () => {
  it('submits on Enter', () => {
    const { onSubmit, textarea } = setup();
    const notPrevented = fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(notPrevented).toBe(false);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('lets Shift+Enter insert a newline instead of submitting', () => {
    const { onSubmit, textarea } = setup();
    const notPrevented = fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true });
    expect(notPrevented).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('does not submit an empty question and shows the character counter', () => {
    const { onSubmit, textarea } = setup('   ');
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText('3 / 1200')).toBeInTheDocument();
  });

  it('is disabled while a response is pending', () => {
    const onSubmit = vi.fn();
    render(
      <MessageComposer
        value="Hello"
        onChange={() => undefined}
        onSubmit={onSubmit}
        attachedClues={[{ id: 'clue_access_log', title: 'Access log' }]}
        onDetachClue={() => undefined}
        disabled
      />,
    );
    const textarea = screen.getByPlaceholderText(COPY.composerPlaceholder);
    expect(textarea).toBeDisabled();
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /remove access log/i })).toBeInTheDocument();
  });
});
