'use client';
import { useRef, useState, type FormEvent } from 'react';
import type { EntityDto } from '@/lib/api-types';
import { LIMITS } from '@/lib/limits';
import { entitySchema, type EntityInput } from '@/lib/validation';
import { Modal } from './Modal';

type Row = { id: number; key: string; type: 'text' | 'number'; value: string; unit: string };

type Props = {
  entity: EntityDto | null;
  knownKeys: string[];
  onSave: (input: EntityInput) => Promise<void>;
  onClose: () => void;
};

export function EntityEditor({ entity, knownKeys, onSave, onClose }: Props) {
  const nextId = useRef(0);
  const blank = (): Row => ({ id: nextId.current++, key: '', type: 'text', value: '', unit: '' });
  const [name, setName] = useState(entity?.name ?? '');
  const [isPrivatePerson, setPrivate] = useState(entity?.isPrivatePerson ?? false);
  const [rows, setRows] = useState<Row[]>(() =>
    entity
      ? entity.attributes.map((a) => ({
          ...blank(),
          key: a.key,
          type: a.type,
          value: String(a.value),
          unit: a.type === 'number' ? (a.unit ?? '') : '',
        }))
      : [blank()],
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [focusId, setFocusId] = useState<number | null>(null);

  const change = (id: number, patch: Partial<Row>) =>
    setRows((list) => list.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const attributes = [];
    for (const row of rows) {
      const key = row.key.trim();
      const value = row.value.trim();
      if (!key && !value) continue;
      if (!key) return setError(`Name the attribute for “${value}”.`);
      if (!value) return setError(`Give “${key}” a value${row.type === 'number' ? ' that is a number' : ''}.`);
      if (row.type === 'number' && !Number.isFinite(Number(value))) return setError(`“${key}” must be a number.`);
      attributes.push(
        row.type === 'number'
          ? { key, type: 'number' as const, value: Number(value), unit: row.unit.trim() || undefined }
          : { key, type: 'text' as const, value },
      );
    }
    const parsed = entitySchema.safeParse({ name, isPrivatePerson, attributes });
    if (!parsed.success) return setError(parsed.error.issues[0]!.message);
    setSaving(true);
    try {
      await onSave(parsed.data);
    } catch (failure) {
      setError((failure as Error).message);
      setSaving(false);
    }
  }

  return (
    <Modal labelledBy="editor-title" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <h2 id="editor-title">{entity ? 'Edit entity' : 'New entity'}</h2>
        <label>
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={LIMITS.name} autoComplete="off" />
        </label>
        <label className="check">
          <input type="checkbox" checked={isPrivatePerson} onChange={(e) => setPrivate(e.target.checked)} />
          This is a private person
        </label>
        <p className="mut">Analysis won’t use general knowledge about a private person, only what you list here.</p>
        <div>
          <h3>Attributes</h3>
          <p className="mut">Name them anything. Each value is text or a number.</p>
        </div>
        <datalist id="known-keys">
          {knownKeys.map((k) => (
            <option key={k} value={k} />
          ))}
        </datalist>
        <div className="attrs">
          {rows.map((row, i) => (
            <div className="at" key={row.id}>
              <input
                list="known-keys"
                value={row.key}
                maxLength={LIMITS.attributeKey}
                placeholder="Attribute"
                aria-label={`Attribute ${i + 1} name`}
                autoFocus={row.id === focusId}
                onChange={(e) => change(row.id, { key: e.target.value })}
              />
              <select
                value={row.type}
                aria-label={`Attribute ${i + 1} type`}
                onChange={(e) => {
                  const type = e.target.value as Row['type'];
                  const keep = type === 'text' || (row.value.trim() !== '' && Number.isFinite(Number(row.value)));
                  change(row.id, { type, value: keep ? row.value : '' });
                }}
              >
                <option value="text">Text</option>
                <option value="number">Number</option>
              </select>
              <div className="val">
                <input
                  value={row.value}
                  type={row.type === 'number' ? 'number' : 'text'}
                  step="any"
                  maxLength={LIMITS.textValue}
                  placeholder="Value"
                  aria-label={`Attribute ${i + 1} value`}
                  onChange={(e) => change(row.id, { value: e.target.value })}
                />
                {row.type === 'number' && (
                  <input
                    className="unit"
                    value={row.unit}
                    maxLength={LIMITS.unit}
                    placeholder="Unit"
                    aria-label={`Attribute ${i + 1} unit, optional`}
                    onChange={(e) => change(row.id, { unit: e.target.value })}
                  />
                )}
              </div>
              <button type="button" className="rm" aria-label={`Remove attribute ${i + 1}`} onClick={() => setRows((l) => l.filter((r) => r.id !== row.id))}>
                ×
              </button>
            </div>
          ))}
        </div>
        <div>
          <button
            type="button"
            disabled={rows.length >= LIMITS.attributesPerEntity}
            onClick={() => {
              const row = blank();
              setFocusId(row.id);
              setRows((l) => [...l, row]);
            }}
          >
            Add attribute
          </button>
        </div>
        <p className="err" role="alert">{error}</p>
        <div className="row">
          <button className="main" disabled={saving}>{saving ? 'Saving…' : 'Save entity'}</button>
          <button type="button" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
