import { useId, useState } from 'react';
import { Bluetooth, Cable, Check, CloudOff, Link2, Link2Off, RefreshCw, TriangleAlert, Wifi } from 'lucide-react';
import { formatCode } from '../core/crypto';
import { DEFAULT_PORT, parseAddress } from '../core/protocol';
import { pcStatus, phoneStatus, type StatusLine, type Tone } from '../core/status';
import { useAdminStatus, useNow } from '../lib/admin';
import { useData } from '../lib/data';
import { useNav } from '../lib/nav';
import { AppBar, Button, Field, Segmented, cx } from './ui';

const TONE_ICON: Record<Tone, React.ReactNode> = {
  ok: <Check aria-hidden="true" size={18} strokeWidth={3} />,
  warn: <TriangleAlert aria-hidden="true" size={18} />,
  error: <CloudOff aria-hidden="true" size={18} />,
  idle: <RefreshCw aria-hidden="true" size={18} />,
  busy: <RefreshCw aria-hidden="true" size={18} className="spin" />,
};

/** Línea de estado con icono + texto: el estado nunca depende solo del color. */
export function StatusRow({ line }: { line: StatusLine }) {
  return (
    <div className={cx('status-row', `status-${line.tone}`)} role="status">
      <span className="status-icon">{TONE_ICON[line.tone]}</span>
      <div className="grow">
        <p className="t-head">{line.title}</p>
        <p className="t-cap status-detail">{line.detail}</p>
      </div>
    </div>
  );
}

/** Resumen de sincronización que se ve en «Hoy»: del lado del teléfono o del PC. */
export function SyncChip() {
  const data = useData();
  const nav = useNav();
  const now = useNow();
  const { status } = useAdminStatus();

  let line: StatusLine | null = null;
  if (data.sync.platform === 'desktop') line = status ? pcStatus(status, now) : null;
  else if (data.data.link) line = phoneStatus(data.data, data.sync.pending, data.sync.syncing, now);
  if (!line) return null;

  return (
    <button type="button" className={cx('sync-chip', `status-${line.tone}`)} onClick={() => nav.setTab(data.sync.platform === 'desktop' ? 'admin' : 'ajustes')}>
      <span className="status-icon">{TONE_ICON[line.tone]}</span>
      <span className="grow sync-chip-text">
        <span className="t-label block">{line.title}</span>
        <span className="t-cap block status-detail">{line.detail}</span>
      </span>
    </button>
  );
}

/** Sección de Ajustes del teléfono: vincular, estado, sincronizar ahora, direcciones y desvincular. */
export function SyncCard() {
  const data = useData();
  const nav = useNav();
  const now = useNow();
  const uid = useId();
  const link = data.data.link;
  const [name, setName] = useState(data.data.device.name);
  const [addrText, setAddrText] = useState('');
  const [editAddr, setEditAddr] = useState(false);
  const [addrErr, setAddrErr] = useState<string | null>(null);

  if (!link) {
    return (
      <div className="card">
        <p className="t-head icon-title"><Link2 aria-hidden="true" size={20} /> Sincronizar con el PC</p>
        <p className="muted">
          Mantén los mismos datos en el teléfono y en el PC. Se conectan por Wi-Fi, por cable USB o por Bluetooth, sin internet ni servidor: solo hace falta Cuota abierta en el PC.
        </p>
        <Button onClick={() => nav.push({ k: 'link' })}>Vincular con un PC</Button>
      </div>
    );
  }

  const line = phoneStatus(data.data, data.sync.pending, data.sync.syncing, now)!;
  const saveAddresses = () => {
    const parts = addrText.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
    if (!parts.length || parts.some((p) => !parseAddress(p))) return setAddrErr('Escribe una dirección por línea, por ejemplo 192.168.1.5:47890.');
    data.sync.setAddresses(parts);
    setEditAddr(false);
    setAddrErr(null);
  };

  return (
    <div className="card stack">
      <StatusRow line={line} />
      <div className="actions tight">
        <Button
          variant="tonal"
          icon={<RefreshCw aria-hidden="true" size={20} className={data.sync.syncing ? 'spin' : undefined} />}
          disabled={data.sync.syncing}
          onClick={() => void data.sync.syncNow().then((o) => nav.showSnack(o.ok ? (o.pushed + o.pulled === 0 ? 'Todo estaba al día' : `Sincronizado: ${o.pushed} enviados, ${o.pulled} recibidos`) : 'No se pudo sincronizar'))}
        >
          {data.sync.syncing ? 'Sincronizando…' : 'Sincronizar ahora'}
        </Button>
        {line.tone === 'error' && link.invalid && <Button onClick={() => nav.push({ k: 'link' })}>Vincular de nuevo</Button>}
      </div>

      <dl className="facts">
        <div><dt className="t-label muted">PC</dt><dd>{link.serverName}</dd></div>
        <div><dt className="t-label muted">Direcciones</dt><dd>{link.addresses.join(', ')}</dd></div>
        <div><dt className="t-label muted">Última vez</dt><dd>{link.lastSyncAt === null ? 'Nunca' : `${link.lastPushed} enviados y ${link.lastPulled} recibidos`}</dd></div>
      </dl>

      {editAddr ? (
        <div className="editor">
          <Field label="Direcciones del PC, una por línea" htmlFor={`${uid}-addr`} error={addrErr} hint="Prueba en orden: la primera que responda se usa. Ej.: 192.168.1.5:47890 y localhost:47890 (cable).">
            <textarea id={`${uid}-addr`} className="input textarea" rows={3} value={addrText} autoCapitalize="none" spellCheck={false}
              onChange={(e) => { setAddrText(e.target.value); setAddrErr(null); }} />
          </Field>
          <div className="actions tight">
            <Button onClick={saveAddresses}>Guardar direcciones</Button>
            <Button variant="text" onClick={() => setEditAddr(false)}>Cancelar</Button>
          </div>
        </div>
      ) : (
        <Button variant="outlined" onClick={() => { setAddrText(link.addresses.join('\n')); setEditAddr(true); }}>Cambiar direcciones</Button>
      )}

      <Field label="Nombre de este teléfono en el PC" htmlFor={`${uid}-name`}>
        <input id={`${uid}-name`} className="input" value={name} maxLength={40} autoComplete="off"
          onChange={(e) => setName(e.target.value)} onBlur={() => data.sync.setDeviceName(name)} />
      </Field>

      <Button
        variant="danger"
        icon={<Link2Off aria-hidden="true" size={20} />}
        onClick={() => nav.askConfirm({
          title: '¿Desvincular de este PC?',
          body: 'Este teléfono conserva todos sus datos, pero deja de sincronizar. En el PC puedes quitarlo también de la lista de dispositivos.',
          confirmLabel: 'Desvincular',
          danger: true,
          onConfirm: () => { data.sync.unlink(); nav.showSnack('Teléfono desvinculado'); },
        })}
      >
        Desvincular de este PC
      </Button>
    </div>
  );
}

type Via = 'wifi' | 'usb' | 'bt';

const VIA: Record<Via, { label: string; icon: React.ReactNode; help: string; example: string }> = {
  wifi: {
    label: 'Wi-Fi', icon: <Wifi aria-hidden="true" size={18} />,
    help: 'El teléfono y el PC deben estar en la misma red Wi-Fi. Escribe la dirección que aparece en el PC, en Administración.',
    example: '192.168.1.5',
  },
  usb: {
    label: 'Cable USB', icon: <Cable aria-hidden="true" size={18} />,
    help: 'Conecta el cable con la depuración USB activada y, en el PC, pulsa «Preparar cable (USB)». La dirección es localhost. Funciona sin Wi-Fi ni internet.',
    example: `localhost:${DEFAULT_PORT}`,
  },
  bt: {
    label: 'Bluetooth', icon: <Bluetooth aria-hidden="true" size={18} />,
    help: 'Empareja el teléfono con el PC y activa «Anclaje Bluetooth» en el teléfono. Crea una red entre los dos: usa la dirección del PC en esa red, que verás en Administración.',
    example: '192.168.44.1',
  },
};

/** Pantalla para vincular el teléfono con el PC: dirección + código que muestra el PC. */
export function LinkPage() {
  const data = useData();
  const nav = useNav();
  const uid = useId();
  const [via, setVia] = useState<Via>('wifi');
  const [addr, setAddr] = useState(data.data.link?.addresses[0] ?? '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pickVia = (v: Via) => {
    setVia(v);
    if (v === 'usb') setAddr(`localhost:${DEFAULT_PORT}`);
    else if (addr.startsWith('localhost')) setAddr('');
  };

  const submit = async () => {
    if (busy) return;
    setError(null);
    setBusy(true);
    const r = await data.sync.link(addr, code);
    setBusy(false);
    if (r.ok) { nav.pop(); nav.showSnack('Vinculado. Sincronizando…'); }
    else { setError(r.error); requestAnimationFrame(() => document.getElementById(`${uid}-code`)?.focus()); }
  };

  const v = VIA[via];
  return (
    <div className="page">
      <AppBar title="Vincular con el PC" onBack={nav.pop} />
      <form className="page-body form" noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <p className="muted">En el PC abre Cuota, entra en <strong>Administración</strong> y pulsa <strong>Vincular dispositivo</strong>. Te mostrará un código de 16 letras y números.</p>

        <div className="field">
          <p className="t-label field-label" id={`${uid}-via`}>¿Cómo se conectan?</p>
          <Segmented<Via>
            label="Tipo de conexión"
            value={via}
            onChange={pickVia}
            options={(Object.keys(VIA) as Via[]).map((k) => ({ value: k, label: VIA[k].label }))}
          />
          <p className="t-cap muted via-help">{v.icon}<span>{v.help}</span></p>
        </div>

        <Field label="Dirección del PC" htmlFor={`${uid}-addr`} hint={`Ej.: ${v.example}`}>
          <input id={`${uid}-addr`} className="input" value={addr} inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            placeholder={v.example} onChange={(e) => { setAddr(e.target.value); setError(null); }} />
        </Field>

        <Field label="Código del PC" htmlFor={`${uid}-code`} error={error}>
          <input id={`${uid}-code`} className="input input-code" value={code} autoCapitalize="characters" autoCorrect="off" spellCheck={false} autoComplete="off"
            placeholder="ABCD-EFGH-JKMN-PQRS" maxLength={24}
            aria-invalid={!!error} aria-describedby={error ? `${uid}-code-err` : undefined}
            onChange={(e) => { setCode(e.target.value); setError(null); }}
            onBlur={() => { const c = code.toUpperCase().replace(/[\s-]/g, ''); if (c.length === 16) setCode(formatCode(c)); }} />
        </Field>

        <div className="form-footer">
          <Button block type="submit" disabled={busy}>{busy ? 'Conectando…' : 'Vincular'}</Button>
        </div>
      </form>
    </div>
  );
}
