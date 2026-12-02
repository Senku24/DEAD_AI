'use client';

import { useEffect, useId, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Eyebrow } from '@/components/ui';
import { useSettings, type SettingsValues } from '@/lib/settings-store';
import { Dialog } from './Dialog';

type VolumeKey = 'master' | 'ambience' | 'effects' | 'voice';

const VOLUMES: Array<{ key: VolumeKey; label: string }> = [
  { key: 'master', label: 'Master volume' },
  { key: 'ambience', label: 'Ambience volume' },
  { key: 'effects', label: 'Sound effects volume' },
  { key: 'voice', label: 'Voice volume' },
];

interface MicOption {
  deviceId: string;
  label: string;
}

type MicState =
  | { kind: 'loading' }
  | { kind: 'unsupported' }
  | { kind: 'ready'; devices: MicOption[]; labelled: boolean };

const noopSubscribe = () => () => {};
const hasDeviceEnumeration = () => typeof navigator.mediaDevices?.enumerateDevices === 'function';

/** Audio inputs the browser exposes. Labels (and real ids) only appear after mic permission. */
function useMicrophones(active: boolean): MicState {
  const supported = useSyncExternalStore(noopSubscribe, hasDeviceEnumeration, () => true);
  const [state, setState] = useState<MicState>({ kind: 'loading' });

  useEffect(() => {
    if (!active || !supported) return;
    const media = navigator.mediaDevices;
    let cancelled = false;
    const refresh = () => {
      media
        .enumerateDevices()
        .then((all) => {
          if (cancelled) return;
          const inputs = all.filter((d) => d.kind === 'audioinput');
          const devices = inputs
            .filter((d) => d.label !== '' && d.deviceId !== '' && d.deviceId !== 'default')
            .map((d) => ({ deviceId: d.deviceId, label: d.label }));
          setState({ kind: 'ready', devices, labelled: inputs.some((d) => d.label !== '') });
        })
        .catch(() => {
          if (!cancelled) setState({ kind: 'unsupported' });
        });
    };
    refresh();
    media.addEventListener?.('devicechange', refresh);
    return () => {
      cancelled = true;
      media.removeEventListener?.('devicechange', refresh);
    };
  }, [active, supported]);

  return supported ? state : { kind: 'unsupported' };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-line py-5 first:pt-0 last:border-b-0 last:pb-0">
      <Eyebrow className="mb-3">{title}</Eyebrow>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function Segmented<T extends string>({
  legend,
  value,
  options,
  onChange,
}: {
  legend: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="flex flex-wrap items-center justify-between gap-3">
      <legend className="float-left text-sm text-bone-200">{legend}</legend>
      <div className="flex rounded-sm border border-line p-0.5">
        {options.map((option) => (
          <label
            key={option.value}
            className="relative inline-flex min-h-11 min-w-20 cursor-pointer items-center justify-center rounded-sm px-4 text-sm text-bone-400 transition-colors duration-[220ms] ease-out hover:text-bone-100 has-checked:bg-ink-800 has-checked:text-brass-300 has-focus-visible:outline-2 has-focus-visible:outline-brass-300"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function SettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const settings = useSettings();
  const set = settings.set;
  const mics = useMicrophones(open);
  const micId = useId();
  const motionLabelId = useId();

  const micDevices = mics.kind === 'ready' ? mics.devices : [];
  const selectedMic =
    settings.micDeviceId && micDevices.some((d) => d.deviceId === settings.micDeviceId)
      ? settings.micDeviceId
      : '';

  return (
    <Dialog open={open} onClose={onClose} title="Settings" eyebrow="CASE FILE PREFERENCES">
      <Section title="Sound">
        {VOLUMES.map(({ key, label }) => (
          <VolumeSlider key={key} label={label} value={settings[key]} onChange={(v) => set({ [key]: v })} />
        ))}
      </Section>

      <Section title="Narration">
        <Segmented<SettingsValues['narration']>
          legend="Default narration"
          value={settings.narration}
          options={[
            { value: 'read', label: 'Read' },
            { value: 'listen', label: 'Listen' },
          ]}
          onChange={(narration) => set({ narration })}
        />
        <p className="text-sm text-bone-400">Captions are always shown in voice mode.</p>
      </Section>

      <Section title="Display">
        <div className="flex items-center justify-between gap-3">
          <span id={motionLabelId} className="text-sm text-bone-200">
            Reduce motion
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={settings.reducedMotion}
            aria-labelledby={motionLabelId}
            onClick={() => set({ reducedMotion: !settings.reducedMotion })}
            className="inline-flex min-h-11 min-w-11 items-center justify-center"
          >
            <span
              aria-hidden="true"
              data-on={settings.reducedMotion}
              className="relative h-6 w-11 rounded-full border border-line bg-ink-800 transition-colors duration-[220ms] ease-out data-[on=true]:border-brass-500 data-[on=true]:bg-brass-500/30"
            >
              <span
                data-on={settings.reducedMotion}
                className="absolute left-0.5 top-0.5 size-4.5 rounded-full bg-bone-400 transition-transform duration-[220ms] ease-out data-[on=true]:translate-x-5 data-[on=true]:bg-brass-300"
              />
            </span>
          </button>
        </div>
        <Segmented<SettingsValues['textSize']>
          legend="Text size"
          value={settings.textSize}
          options={[
            { value: 'standard', label: 'Standard' },
            { value: 'large', label: 'Large' },
          ]}
          onChange={(textSize) => set({ textSize })}
        />
      </Section>

      <Section title="Microphone">
        {mics.kind === 'unsupported' ? (
          <p className="text-sm text-bone-400">This browser does not expose microphone selection.</p>
        ) : (
          <div className="space-y-2">
            <label htmlFor={micId} className="block text-sm text-bone-200">
              Microphone
            </label>
            <select
              id={micId}
              value={selectedMic}
              onChange={(e) => set({ micDeviceId: e.target.value === '' ? null : e.target.value })}
              className="min-h-11 w-full rounded-sm border border-line bg-ink-800 px-3 text-sm text-bone-100 hover:border-brass-500"
            >
              <option value="">Default microphone</option>
              {micDevices.map((device) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label}
                </option>
              ))}
            </select>
            {mics.kind === 'ready' && !mics.labelled ? (
              <p className="text-xs text-bone-400">
                Device names appear after you allow microphone access.
              </p>
            ) : null}
          </div>
        )}
      </Section>

      <Section title="Privacy">
        <p className="text-sm leading-relaxed text-bone-200">
          Microphone audio is processed for transcription by the speech provider. DEAD AIR keeps the
          transcript for this case only and never stores raw microphone recordings. Case data is
          deleted automatically after a short retention window.
        </p>
        <p className="text-sm leading-relaxed text-bone-200">
          Character and narrator voices are AI-generated.
        </p>
      </Section>
    </Dialog>
  );
}

function VolumeSlider({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const percent = Math.round(value * 100);
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1">
      <label htmlFor={id} className="text-sm text-bone-200">
        {label}
      </label>
      <output htmlFor={id} className="font-mono text-xs text-bone-400">
        {percent}%
      </output>
      <input
        id={id}
        type="range"
        min={0}
        max={100}
        step={5}
        value={percent}
        aria-valuetext={`${percent}%`}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="col-span-2 h-11 w-full cursor-pointer accent-brass-500"
      />
    </div>
  );
}
