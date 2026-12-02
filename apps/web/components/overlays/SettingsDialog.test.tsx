import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, useSettings } from '@/lib/settings-store';
import { SettingsDialog } from './SettingsDialog';

function stubDevices(devices: Array<Partial<MediaDeviceInfo>>) {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      enumerateDevices: vi.fn().mockResolvedValue(devices),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    },
  });
}

describe('SettingsDialog', () => {
  beforeEach(() => useSettings.setState({ ...DEFAULT_SETTINGS }));
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'mediaDevices');
  });

  it('binds volume, narration, motion and text size controls to the settings store', () => {
    stubDevices([]);
    render(<SettingsDialog open onClose={() => {}} />);

    fireEvent.change(screen.getByLabelText('Master volume'), { target: { value: '25' } });
    expect(useSettings.getState().master).toBe(0.25);

    fireEvent.click(screen.getByRole('radio', { name: 'Listen' }));
    expect(useSettings.getState().narration).toBe('listen');

    fireEvent.click(screen.getByRole('switch', { name: 'Reduce motion' }));
    expect(useSettings.getState().reducedMotion).toBe(true);

    fireEvent.click(screen.getByRole('radio', { name: 'Large' }));
    expect(useSettings.getState().textSize).toBe('large');
  });

  it('lists labelled audio inputs and stores the chosen microphone', async () => {
    stubDevices([
      { kind: 'audioinput', deviceId: 'default', label: 'Default - Built-in' },
      { kind: 'audioinput', deviceId: 'usb-1', label: 'Ribbon USB' },
      { kind: 'videoinput', deviceId: 'cam', label: 'Camera' },
    ]);
    render(<SettingsDialog open onClose={() => {}} />);

    const select = screen.getByLabelText('Microphone');
    await waitFor(() => expect(screen.getByRole('option', { name: 'Ribbon USB' })).toBeInTheDocument());
    expect(screen.queryByRole('option', { name: 'Camera' })).not.toBeInTheDocument();

    fireEvent.change(select, { target: { value: 'usb-1' } });
    expect(useSettings.getState().micDeviceId).toBe('usb-1');
  });

  it('offers only the default microphone before permission exposes device labels', async () => {
    const enumerate = vi.fn().mockResolvedValue([
      { kind: 'audioinput', deviceId: '', label: '' },
    ]);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { enumerateDevices: enumerate, addEventListener: vi.fn(), removeEventListener: vi.fn() },
    });
    render(<SettingsDialog open onClose={() => {}} />);

    await waitFor(() => expect(enumerate).toHaveBeenCalled());
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent('Default microphone');
  });

  it('shows the privacy note and the AI-generated voice disclosure', () => {
    stubDevices([]);
    render(<SettingsDialog open onClose={() => {}} />);
    expect(screen.getByText(/processed for transcription/i)).toBeInTheDocument();
    expect(screen.getByText(/never stores raw microphone recordings/i)).toBeInTheDocument();
    expect(screen.getByText(/voices are AI-generated/i)).toBeInTheDocument();
  });
});
