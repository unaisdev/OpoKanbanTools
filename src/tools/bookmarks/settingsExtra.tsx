import { useEffect, useRef, useState } from 'react';
import type { ToolSettingsExtraProps } from '@/src/core/types';
import {
  EXPORT_KIND,
  readBookmarks,
  sanitizeBookmarks,
  watchBookmarks,
  writeBookmarks,
  type Bookmarks,
} from './store';
import styles from './settingsExtra.module.css';

/**
 * Options block of Marcadores y notas: how many there are, and export,
 * import (merged, the newest entry wins) and delete-all of the data, which
 * lives only in this browser.
 */

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The bookmarks of an exported file (or a bare `{ id: entry }` object). */
function parseImport(text: string): Bookmarks {
  const raw = JSON.parse(text) as unknown;
  const data =
    raw && typeof raw === 'object' && (raw as { kind?: unknown }).kind === EXPORT_KIND
      ? (raw as { bookmarks?: unknown }).bookmarks
      : raw;
  return sanitizeBookmarks(data);
}

type Message = { tone: 'ok' | 'bad'; text: string };

export function BookmarksSettingsExtra({ disabled }: ToolSettingsExtraProps) {
  const [all, setAll] = useState<Bookmarks | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [confirming, setConfirming] = useState(false);
  const importInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    void readBookmarks().then((value) => alive && setAll(value));
    const unwatch = watchBookmarks((value) => setAll(value));
    return () => {
      alive = false;
      unwatch();
    };
  }, []);

  useEffect(() => {
    if (!confirming) return;
    const timer = window.setTimeout(() => setConfirming(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirming]);

  const entries = Object.values(all ?? {});
  const stars = entries.filter((b) => b.star).length;
  const notes = entries.filter((b) => b.note).length;

  const onExport = () => {
    const date = new Date().toISOString().slice(0, 10);
    download(
      `opokanbantools-marcadores-${date}.json`,
      JSON.stringify({ kind: EXPORT_KIND, version: 1, bookmarks: all ?? {} }, null, 2),
    );
  };

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const incoming = parseImport(await file.text());
      const count = Object.keys(incoming).length;
      if (!count) throw new Error('empty');
      const current = await readBookmarks();
      const merged: Bookmarks = { ...current };
      for (const [id, entry] of Object.entries(incoming)) {
        const mine = current[id];
        if (!mine || entry.updatedAt >= mine.updatedAt) merged[id] = entry;
      }
      await writeBookmarks(merged);
      setMessage({ tone: 'ok', text: `Importadas ${count} tareas (si ya existían, gana la versión más reciente).` });
    } catch {
      setMessage({ tone: 'bad', text: 'El archivo no es una exportación de marcadores válida.' });
    }
  };

  const onClear = async () => {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    await writeBookmarks({});
    setMessage({ tone: 'ok', text: 'Marcadores y notas borrados.' });
  };

  return (
    <div className={styles.root}>
      <h4 className={styles.heading}>Tus datos</h4>
      <p className={styles.hint}>
        {all === null
          ? 'Cargando…'
          : `${stars} ${stars === 1 ? 'tarea marcada' : 'tareas marcadas'} y ${notes} ${
              notes === 1 ? 'nota' : 'notas'
            }. Se guardan solo en este navegador: exporta un archivo para copiarlas a otro.`}
      </p>
      <div className={styles.row}>
        <button type="button" className={styles.button} onClick={onExport} disabled={!entries.length}>
          Exportar
        </button>
        <button
          type="button"
          className={styles.button}
          disabled={disabled}
          onClick={() => importInput.current?.click()}
        >
          Importar…
        </button>
        <button
          type="button"
          className={`${styles.button} ${confirming ? styles.danger : ''}`}
          disabled={disabled || !entries.length}
          onClick={() => void onClear()}
        >
          {confirming ? 'Pulsa otra vez para borrarlo todo' : 'Borrar todo'}
        </button>
        <input
          ref={importInput}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            void onImport(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      {message ? (
        <p className={styles.message} data-tone={message.tone} role="status">
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
