import { useId, useState } from 'react';
import { Bluetooth, Cable, Copy, Download, FolderOpen, Link2, Monitor, Pencil, Plug, Power, Smartphone, Trash2, Wifi } from 'lucide-react';
import type { AdminApi, AdminStatus, ExportKind, NetAddress } from '../core/admin';
import { formatCode } from '../core/crypto';
import type { DeviceView } from '../core/hub';
import { deviceStatus, pcStatus } from '../core/status';
import { useAdminStatus, useNow } from '../lib/admin';
import { useNav } from '../lib/nav';
import { fmtClock, fmtExact, fmtWhen } from '../lib/when';
import { BudgetForm } from './BudgetForm';
import { StatusRow } from './SyncUi';
import { AppBar, Button, Field, Group, Segmented, Switch, cx } from './ui';

const KIND_ICON: Record<NetAddress['kind'], React.ReactNode> = {
  wifi: <Wifi aria-hidden="true" size={18} />,
  ethernet: <Plug aria-hidden="true" size={18} />,
  usb: <Cable aria-hidden="true" size={18} />,
  bluetooth: <Bluetooth aria-hidden="true" size={18} />,
  other: <Monitor aria-hidden="true" size={18} />,
};
const KIND_LABEL: Record<NetAddress['kind'], string> = {
  wifi: 'Wi-Fi', ethernet: 'Cable de red', usb: 'Cable USB (conexión compartida)', bluetooth: 'Bluetooth (anclaje)', other: 'Otra red',
};

/** Primer uso en el PC: traer los datos del teléfono (vincularlo) o empezar un presupuesto aquí. */
export function DesktopWelcome() {
  const [own, setOwn] = useState(false);
  if (own) return <BudgetForm mode="setup" />;
  return (
    <div className="welcome">
      <div className="welcome-head">
        <h1 className="t-title">Bienvenido a Cuota en el PC</h1>
        <p className="muted">Si ya la usas en el teléfono, vincúlalo y tus datos llegan solos. Si no, empieza un presupuesto aquí.</p>
        <Button variant="outlined" onClick={() => setOwn(true)}>Empezar un presupuesto en el PC</Button>
      </div>
      <AdminScreen />
    </div>
  );
}

export function AdminScreen() {
  const { status, api, now } = useAdminStatus();
  const nav = useNav();

  if (!api || !status) {
    return (<><AppBar title="Administración" /><div className="screen-body"><p className="muted">Cargando…</p></div></>);
  }
  return (
    <>
      <AppBar title="Administración" />
      <div className="screen-body admin">
        <StatusRow line={pcStatus(status, now)} />
        <ServiceSection api={api} s={status} />
        <AddressSection api={api} s={status} />
        <DevicesSection api={api} s={status} now={now} />
        <ExportSection api={api} />
        <LogSection s={status} />
        <section aria-labelledby="adm-danger">
          <h2 className="t-label muted section-title" id="adm-danger">Zona delicada</h2>
          <div className="actions">
            <Button
              variant="danger"
              icon={<Trash2 aria-hidden="true" size={20} />}
              onClick={() => nav.askConfirm({
                title: '¿Borrar todos los datos del PC?',
                body: 'Se borran el presupuesto, los gastos, productos y categorías del PC y se desvinculan todos los dispositivos. Los teléfonos conservan sus propios datos. Si quieres guardar una copia, exporta antes.',
                confirmLabel: 'Borrar y desvincular todo',
                danger: true,
                onConfirm: () => { void api.resetAll().then(() => nav.showSnack('Datos del PC borrados')); },
              })}
            >
              Borrar todos los datos del PC
            </Button>
            <Button variant="outlined" icon={<Power aria-hidden="true" size={20} />} onClick={() => nav.askConfirm({
              title: '¿Salir de Cuota?',
              body: 'Se cierra la app y también el puerto de sincronización. Los teléfonos no podrán sincronizar hasta que vuelvas a abrirla.',
              confirmLabel: 'Salir de Cuota',
              onConfirm: () => api.quit(),
            })}>
              Salir de Cuota y cerrar el puerto
            </Button>
          </div>
          <p className="t-cap muted about">Versión {status.version}, {status.memoryMb} MB en uso. Equipo: {status.computerName}.</p>
        </section>
      </div>
    </>
  );
}

// ───────── Servicio ─────────

function ServiceSection({ api, s }: { api: AdminApi; s: AdminStatus }) {
  const uid = useId();
  const nav = useNav();
  const [port, setPort] = useState(String(s.settings.port));
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const applyPort = async () => {
    const n = Number(port);
    if (!Number.isInteger(n) || n < 1024 || n > 65535) return setErr('Usa un número entre 1024 y 65535.');
    setErr(null);
    setBusy(true);
    const r = await api.setSettings({ port: n });
    setBusy(false);
    if (!r.server.listening && r.settings.enabled) setErr(r.server.error ?? 'No se pudo abrir ese puerto.');
    else nav.showSnack(`Puerto ${n} aplicado`);
  };

  return (
    <section aria-labelledby="adm-svc">
      <h2 className="t-label muted section-title" id="adm-svc">Servicio de sincronización</h2>
      <div className="card stack">
        <Switch
          label="Puerto de sincronización encendido"
          hint={s.settings.enabled
            ? (s.server.listening ? `Escuchando en el puerto ${s.server.port}. Apágalo para ahorrar recursos: Cuota deja de aceptar conexiones.` : (s.server.error ?? 'No se pudo abrir el puerto.'))
            : 'Apagado: Cuota no escucha en la red y los teléfonos no pueden sincronizar.'}
          checked={s.settings.enabled}
          onChange={(enabled) => void api.setSettings({ enabled })}
        />
        <div>
          <p className="t-head icon-title">Quién puede conectarse</p>
          <Segmented<'lan' | 'local'>
            label="Alcance del puerto"
            value={s.settings.scope}
            onChange={(scope) => void api.setSettings({ scope })}
            options={[{ value: 'lan', label: 'Red local' }, { value: 'local', label: 'Solo este equipo' }]}
          />
          <p className="t-cap muted scope-help">
            {s.settings.scope === 'lan' ? 'Wi-Fi, cable y Bluetooth: cualquier dispositivo de tu red que tenga el código de vinculación.' : 'Solo programas de este PC (por ejemplo, un teléfono por cable con «Preparar cable»).'}
          </p>
        </div>
        <Field label="Número de puerto" htmlFor={`${uid}-port`} error={err} hint="Cámbialo solo si otro programa ya usa este.">
          <div className="inline-field">
            <input id={`${uid}-port`} className="input" inputMode="numeric" value={port} aria-invalid={!!err}
              onChange={(e) => { setPort(e.target.value.replace(/\D/g, '').slice(0, 5)); setErr(null); }} />
            <Button variant="tonal" disabled={busy || Number(port) === s.settings.port} onClick={() => void applyPort()}>Aplicar</Button>
          </div>
        </Field>
        <Switch label="Abrir con Windows, en segundo plano" hint="Así el puerto ya está escuchando cuando enciendas el PC." checked={s.settings.autostart} onChange={(autostart) => void api.setSettings({ autostart })} />
        <Switch label="Seguir en segundo plano al cerrar la ventana" hint="Cuota queda en la bandeja del sistema (junto al reloj). Con el puerto apagado, consume muy poco." checked={s.settings.closeToTray} onChange={(closeToTray) => void api.setSettings({ closeToTray })} />
      </div>
    </section>
  );
}

// ───────── Direcciones ─────────

function AddressSection({ api, s }: { api: AdminApi; s: AdminStatus }) {
  const nav = useNav();
  const [busy, setBusy] = useState(false);
  const port = s.server.port;
  return (
    <section aria-labelledby="adm-addr">
      <h2 className="t-label muted section-title" id="adm-addr">Direcciones para conectar el teléfono</h2>
      <div className="card stack">
        {!s.settings.enabled || !s.server.listening ? (
          <p className="muted">Enciende el puerto para conectar un teléfono.</p>
        ) : (
          <>
            <Group label="Direcciones del PC">
              {s.addresses.map((a) => (
                <div key={a.address} className="row-item">
                  <span className="row-icon" aria-hidden="true">{KIND_ICON[a.kind]}</span>
                  <span className="grow">
                    <span className="t-head block addr">{a.address}:{port}</span>
                    <span className="t-cap muted block">{KIND_LABEL[a.kind]}, {a.name}</span>
                  </span>
                  <button type="button" className="icon-btn" aria-label={`Copiar ${a.address}:${port}`} onClick={() => { api.copy(`${a.address}:${port}`); nav.showSnack('Dirección copiada'); }}>
                    <Copy aria-hidden="true" />
                  </button>
                </div>
              ))}
              {s.addresses.length === 0 && <p className="muted row-item">No se encontró ninguna red activa. Conecta el PC a Wi-Fi o usa el cable.</p>}
            </Group>
            <div>
              <Button
                variant="outlined"
                icon={<Cable aria-hidden="true" size={20} />}
                disabled={busy}
                onClick={() => { setBusy(true); void api.adbReverse().then((r) => { setBusy(false); nav.showSnack(r.message); }); }}
              >
                Preparar cable (USB)
              </Button>
              <p className="t-cap muted via-note">
                {s.adbAvailable
                  ? 'Con el teléfono conectado por USB y la depuración activada, crea el túnel: en el teléfono la dirección es localhost.'
                  : 'No se encontró «adb» en este PC. Alternativa: activa «Conexión por USB (anclaje)» en el teléfono y usa la dirección que aparezca arriba.'}
              </p>
            </div>
            <p className="t-cap muted">
              Bluetooth: empareja el teléfono con el PC y activa «Anclaje Bluetooth» en el teléfono; aparecerá una dirección de tipo «Bluetooth (anclaje)». Un enlace Bluetooth directo, sin esa red, no es posible desde el navegador del teléfono.
            </p>
          </>
        )}
      </div>
    </section>
  );
}

// ───────── Dispositivos ─────────

function DevicesSection({ api, s, now }: { api: AdminApi; s: AdminStatus; now: number }) {
  const nav = useNav();
  return (
    <section aria-labelledby="adm-dev">
      <h2 className="t-label muted section-title" id="adm-dev">Dispositivos vinculados ({s.hub.devices.length})</h2>
      <div className="stack-list">
        {s.hub.devices.length === 0 && <p className="muted">Todavía no hay ninguno. Vincula un teléfono con el botón de abajo.</p>}
        {s.hub.devices.map((d) => <DeviceCard key={d.id} d={d} api={api} now={now} onRevoke={() => nav.askConfirm({
          title: `¿Desvincular «${d.name}»?`,
          body: 'Deja de sincronizar con este PC. Conserva los datos que ya tenga; para volver a usarlo tendrás que vincularlo de nuevo con un código.',
          confirmLabel: 'Desvincular',
          danger: true,
          onConfirm: () => { void api.revokeDevice(d.id).then(() => nav.showSnack('Dispositivo desvinculado')); },
        })} />)}
      </div>
      <PairingPanel api={api} s={s} />
    </section>
  );
}

function DeviceCard({ d, api, now, onRevoke }: { d: DeviceView; api: AdminApi; now: number; onRevoke: () => void }) {
  const uid = useId();
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(d.name);
  const line = deviceStatus(d, now);
  const drift = d.clockDriftMs === null ? null : Math.round(d.clockDriftMs / 1000);
  return (
    <div className="card dev-card">
      <div className="between">
        <p className="t-head icon-title"><Smartphone aria-hidden="true" size={20} /> {d.name}</p>
        <div className="actions row">
          <button type="button" className="icon-btn" aria-label={`Cambiar el nombre de ${d.name}`} onClick={() => { setName(d.name); setEdit((v) => !v); }}><Pencil aria-hidden="true" /></button>
        </div>
      </div>
      {edit && (
        <div className="inline-field">
          <label className="sr" htmlFor={`${uid}-n`}>Nombre del dispositivo</label>
          <input id={`${uid}-n`} className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
          <Button variant="tonal" onClick={() => { void api.renameDevice(d.id, name); setEdit(false); }}>Guardar</Button>
        </div>
      )}
      <StatusRow line={line} />
      <dl className="facts">
        <div><dt className="t-label muted">Última sincronización</dt><dd>{d.lastSyncAt === null ? 'Nunca' : `${fmtWhen(d.lastSyncAt, now)} (${fmtExact(d.lastSyncAt)})`}</dd></div>
        <div><dt className="t-label muted">Último intercambio</dt><dd>{d.lastSyncAt === null ? 'Sin datos' : `${d.lastPulled} enviados al teléfono, ${d.lastPushed} recibidos de él`}</dd></div>
        <div><dt className="t-label muted">Vinculado</dt><dd>{fmtExact(d.pairedAt)}, desde {d.lastIp || 'sin dirección'}</dd></div>
        <div><dt className="t-label muted">Versión de la app</dt><dd>{d.appVersion || 'desconocida'}{drift !== null && Math.abs(drift) > 120 ? `, reloj desfasado ${Math.round(drift / 60)} min` : ''}</dd></div>
        {d.lastError && <div><dt className="t-label muted">Último error</dt><dd>{d.lastError}</dd></div>}
      </dl>
      <Button variant="danger" icon={<Trash2 aria-hidden="true" size={20} />} onClick={onRevoke}>Desvincular</Button>
    </div>
  );
}

function PairingPanel({ api, s }: { api: AdminApi; s: AdminStatus }) {
  const now = useNow(1000);
  const p = s.hub.pairing;
  const left = p ? Math.max(0, Math.ceil((p.expiresAt - now) / 1000)) : 0;
  const port = s.server.port;
  if (!p || left === 0) {
    return (
      <div className="actions">
        <Button icon={<Link2 aria-hidden="true" size={20} />} disabled={!s.settings.enabled || !s.server.listening} onClick={() => void api.startPairing()}>
          Vincular dispositivo nuevo
        </Button>
        {(!s.settings.enabled || !s.server.listening) && <p className="t-cap muted">Enciende el puerto de sincronización para vincular.</p>}
      </div>
    );
  }
  return (
    <div className="card pairing" role="region" aria-label="Vincular dispositivo">
      <p className="t-label">Escribe este código en el teléfono (Ajustes, Sincronizar con el PC)</p>
      <p className="pair-code" aria-label={`Código ${formatCode(p.code).split('').join(' ')}`}>{formatCode(p.code)}</p>
      <p className="t-cap">Y esta dirección: <strong className="addr">{s.addresses[0] ? `${s.addresses[0].address}:${port}` : `localhost:${port}`}</strong> (o la que corresponda a tu conexión).</p>
      <p className="t-cap">Válido {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} min, para un solo dispositivo. Se cierra tras 5 intentos fallidos.</p>
      <div className="actions row">
        <Button variant="outlined" onClick={() => api.copy(formatCode(p.code))}>Copiar código</Button>
        <Button variant="text" onClick={() => void api.cancelPairing()}>Cancelar</Button>
      </div>
    </div>
  );
}

// ───────── Exportar ─────────

function ExportSection({ api }: { api: AdminApi }) {
  const nav = useNav();
  const [busy, setBusy] = useState<ExportKind | null>(null);
  const run = async (kind: ExportKind) => {
    setBusy(kind);
    const r = await api.exportData(kind);
    setBusy(null);
    if (r.ok) nav.showSnack(`Guardado en ${r.path}`);
    else if (r.error) nav.showSnack(r.error);
  };
  return (
    <section aria-labelledby="adm-exp">
      <h2 className="t-label muted section-title" id="adm-exp">Exportar datos</h2>
      <div className="card stack">
        <p className="muted">Guarda una copia de lo que hay en el PC (ya incluye lo sincronizado desde los teléfonos). Los CSV se abren directamente en Excel.</p>
        <div className="actions">
          <Button variant="tonal" icon={<Download aria-hidden="true" size={20} />} disabled={busy !== null} onClick={() => void run('csv-expenses')}>Gastos (CSV para Excel)</Button>
          <Button variant="tonal" icon={<Download aria-hidden="true" size={20} />} disabled={busy !== null} onClick={() => void run('csv-days')}>Resumen por día (CSV)</Button>
          <Button variant="outlined" icon={<Download aria-hidden="true" size={20} />} disabled={busy !== null} onClick={() => void run('json')}>Copia completa (JSON)</Button>
          <Button variant="text" icon={<FolderOpen aria-hidden="true" size={20} />} onClick={() => void api.openDataDir()}>Abrir la carpeta de datos</Button>
        </div>
      </div>
    </section>
  );
}

// ───────── Registro ─────────

function LogSection({ s }: { s: AdminStatus }) {
  const log = s.hub.log.slice(0, 15);
  return (
    <section aria-labelledby="adm-log">
      <h2 className="t-label muted section-title" id="adm-log">Registro de sincronizaciones</h2>
      {log.length === 0 ? <p className="muted">Aún no hay sincronizaciones.</p> : (
        <Group label="Últimas sincronizaciones">
          {log.map((e, i) => (
            <div key={`${e.t}-${i}`} className="row-item log-row">
              <span className={cx('log-dot', e.ok ? 'ok' : 'bad')} aria-hidden="true" />
              <span className="grow">
                <span className="t-body block">{e.name}: {e.ok ? `${e.pushed} recibidos, ${e.pulled} enviados` : e.error ?? 'Falló'}</span>
                <span className="t-cap muted block">{fmtClock(e.t)}, {e.ms} ms, {e.ok ? 'correcta' : 'con error'}</span>
              </span>
            </div>
          ))}
        </Group>
      )}
    </section>
  );
}
