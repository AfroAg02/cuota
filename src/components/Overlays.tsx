import { useEffect } from 'react';
import { TriangleAlert } from 'lucide-react';
import { useNav } from '../lib/nav';
import { RecapView } from './Recap';
import { Button, Dialog, Money } from './ui';

function SnackbarHost() {
  const { snack, dismissSnack } = useNav();
  useEffect(() => {
    if (!snack) return;
    const id = window.setTimeout(dismissSnack, snack.action ? 8000 : 5000);
    return () => window.clearTimeout(id);
  }, [snack, dismissSnack]);

  return (
    <div className="snack-host" role="status" aria-live="polite">
      {snack && (
        <div className="snack" key={snack.key}>
          <span className="snack-msg">{snack.msg}</span>
          {snack.action && (
            <button
              type="button"
              className="snack-action"
              onClick={() => { const run = snack.action!.run; dismissSnack(); run(); }}
            >
              {snack.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function Overlays() {
  const nav = useNav();
  const { confirm, weekAlert, recap } = nav;
  return (
    <>
      {recap && <RecapView recap={recap} onClose={nav.closeRecap} />}
      {weekAlert && (
        <Dialog
          role="alertdialog"
          title="Te pasaste de la semana"
          icon={<TriangleAlert size={32} />}
          onClose={nav.closeWeekAlert}
          actions={
            <>
              <Button data-autofocus onClick={nav.closeWeekAlert}>Entendido</Button>
              {weekAlert.undo && (
                <Button variant="outlined" onClick={() => { const u = weekAlert.undo!; nav.closeWeekAlert(); u(); }}>
                  Deshacer este gasto
                </Button>
              )}
            </>
          }
        >
          <p>
            En la semana {weekAlert.weekNumber} llevas <strong><Money v={weekAlert.spent} /></strong> y su límite es{' '}
            <Money v={weekAlert.budget} />. Son <strong><Money v={weekAlert.overBy} /></strong> de más.
          </p>
        </Dialog>
      )}
      {confirm && (
        <Dialog
          title={confirm.title}
          onClose={nav.closeConfirm}
          actions={
            <>
              <Button data-autofocus variant="outlined" onClick={nav.closeConfirm}>Cancelar</Button>
              <Button
                variant={confirm.danger ? 'danger' : 'filled'}
                onClick={() => { const go = confirm.onConfirm; nav.closeConfirm(); go(); }}
              >
                {confirm.confirmLabel}
              </Button>
            </>
          }
        >
          <p>{confirm.body}</p>
        </Dialog>
      )}
      <SnackbarHost />
    </>
  );
}
