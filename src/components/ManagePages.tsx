import { useEffect, useId, useState } from 'react';
import { ChevronRight, Package, Plus, Trash2 } from 'lucide-react';
import { useData } from '../lib/data';
import { useNav } from '../lib/nav';
import { OTHER_CATEGORY_ID } from '../lib/types';
import { CatMark, CategoryEditor } from './common';
import { AppBar, Button, EmptyState, Field, Group, Money, cx } from './ui';
import { catVar } from '../lib/palette';
import { productKey } from '../lib/stats';
import { productUsage } from '../lib/derived';

export function CategoriesPage() {
  const { data } = useData();
  const nav = useNav();
  const counts = new Map<string, number>();
  for (const e of data.expenses) counts.set(e.categoryId, (counts.get(e.categoryId) ?? 0) + 1);

  return (
    <div className="page">
      <AppBar title="Categorías" onBack={nav.pop} />
      <div className="page-body">
        <Group>
          {data.categories.map((c) => (
            <button key={c.id} type="button" className="row-item row-btn" onClick={() => nav.push({ k: 'category', id: c.id })}>
              <CatMark color={c.color} />
              <span className="grow">
                <span className="t-head block">{c.name}</span>
                <span className="t-cap muted block">{counts.get(c.id) ?? 0} {(counts.get(c.id) ?? 0) === 1 ? 'gasto' : 'gastos'}</span>
              </span>
              <ChevronRight aria-hidden="true" className="muted" />
            </button>
          ))}
        </Group>
        <div className="actions">
          <Button icon={<Plus aria-hidden="true" size={20} />} onClick={() => nav.push({ k: 'category' })}>Nueva categoría</Button>
        </div>
      </div>
    </div>
  );
}

export function CategoryPage({ id }: { id?: string }) {
  const data = useData();
  const nav = useNav();
  const cat = id ? data.data.categories.find((c) => c.id === id) : undefined;

  useEffect(() => {
    if (id && !cat) nav.pop();
  }, [id, cat, nav]);
  if (id && !cat) return null;

  const others = data.data.categories.filter((c) => c.id !== id);
  const used = id ? data.data.expenses.filter((e) => e.categoryId === id).length : 0;

  return (
    <div className="page">
      <AppBar title={cat ? 'Editar categoría' : 'Nueva categoría'} onBack={nav.pop} />
      <div className="page-body">
        <div className="card">
          <CategoryEditor
            initial={cat ? { name: cat.name, color: cat.color } : undefined}
            others={others}
            saveLabel="Guardar"
            onSave={(name, color) => {
              if (cat) data.updateCategory(cat.id, { name, color });
              else data.addCategory(name, color);
              nav.pop();
              nav.showSnack(cat ? 'Categoría guardada' : 'Categoría creada');
            }}
            onCancel={nav.pop}
            onDelete={cat && cat.id !== OTHER_CATEGORY_ID ? () => nav.askConfirm({
              title: `¿Eliminar «${cat.name}»?`,
              body: used > 0
                ? `Sus ${used} ${used === 1 ? 'gasto pasa' : 'gastos pasan'} a la categoría «Otros». No se pierde ningún gasto.`
                : 'No tiene gastos, así que no cambia nada más.',
              confirmLabel: 'Eliminar categoría',
              danger: true,
              onConfirm: () => { data.deleteCategory(cat.id); nav.pop(); nav.showSnack('Categoría eliminada'); },
            }) : undefined}
          />
        </div>
        {cat?.id === OTHER_CATEGORY_ID && (
          <p className="t-cap muted">«Otros» recibe los gastos de las categorías que elimines, por eso no se puede borrar.</p>
        )}
      </div>
    </div>
  );
}

export function ProductsPage() {
  const { data } = useData();
  const nav = useNav();
  const catById = new Map(data.categories.map((c) => [c.id, c]));
  const usage = productUsage(data.expenses, data.products);
  const u = (p: (typeof data.products)[number]) => usage.get(productKey(p.name)) ?? { uses: 0, lastAmount: p.lastAmount, lastUsed: 0 };
  const sorted = [...data.products].sort((a, z) => u(z).uses - u(a).uses || a.name.localeCompare(z.name, 'es'));

  return (
    <div className="page">
      <AppBar title="Productos guardados" onBack={nav.pop} />
      <div className="page-body">
        {sorted.length === 0 ? (
          <EmptyState
            icon={<Package size={32} />}
            title="Aún no hay productos"
            body="Cada producto que registres en un gasto se guarda aquí para elegirlo rápido la próxima vez."
          />
        ) : (
          <Group>
            {sorted.map((p) => (
              <button key={p.id} type="button" className="row-item row-btn" onClick={() => nav.push({ k: 'product', id: p.id })}>
                <CatMark color={catById.get(p.categoryId)?.color ?? 'pizarra'} />
                <span className="grow">
                  <span className="t-head clamp2 block">{p.name}</span>
                  <span className="t-cap muted block">
                    {catById.get(p.categoryId)?.name ?? 'Sin categoría'}, último monto <Money v={u(p).lastAmount} />
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="muted" />
              </button>
            ))}
          </Group>
        )}
      </div>
    </div>
  );
}

export function ProductPage({ id }: { id: string }) {
  const data = useData();
  const nav = useNav();
  const uid = useId();
  const product = data.data.products.find((p) => p.id === id);
  const [name, setName] = useState(product?.name ?? '');
  const [categoryId, setCategoryId] = useState(product?.categoryId ?? OTHER_CATEGORY_ID);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!product) nav.pop();
  }, [product, nav]);
  if (!product) return null;

  const save = () => {
    const n = name.trim();
    if (!n) return setError('Escribe el nombre del producto.');
    if (data.data.products.some((p) => p.id !== id && productKey(p.name) === productKey(n))) {
      return setError('Ya tienes un producto guardado con ese nombre.');
    }
    data.updateProduct(id, { name: n, categoryId });
    nav.pop();
    nav.showSnack('Producto guardado');
  };

  return (
    <div className="page">
      <AppBar title="Editar producto" onBack={nav.pop} />
      <form className="page-body form" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label="Nombre" htmlFor={`${uid}-n`} error={error}>
          <input
            id={`${uid}-n`}
            className="input"
            value={name}
            maxLength={60}
            autoComplete="off"
            aria-invalid={!!error}
            aria-describedby={error ? `${uid}-n-err` : undefined}
            onChange={(e) => { setName(e.target.value); setError(null); }}
          />
        </Field>
        <div className="field">
          <p className="t-label field-label" id={`${uid}-c`}>Categoría</p>
          <div className="chips" role="radiogroup" aria-labelledby={`${uid}-c`}>
            {data.data.categories.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={c.id === categoryId}
                className={cx('chip chip-cat', c.id === categoryId && 'chip-on')}
                onClick={() => setCategoryId(c.id)}
              >
                <span className="cat-dot" style={{ background: catVar(c.color) }} aria-hidden="true" />
                <span>{c.name}</span>
              </button>
            ))}
          </div>
        </div>
        <p className="t-cap muted">
          Cambiar el nombre o la categoría también actualiza los gastos que ya registraste con este producto.
        </p>
        <Button
          variant="danger"
          icon={<Trash2 aria-hidden="true" size={20} />}
          onClick={() => nav.askConfirm({
            title: `¿Quitar «${product.name}» de los guardados?`,
            body: 'Sus gastos ya registrados se conservan tal cual. Solo deja de aparecer como sugerencia.',
            confirmLabel: 'Quitar producto',
            danger: true,
            onConfirm: () => { data.deleteProduct(id); nav.pop(); nav.showSnack('Producto quitado'); },
          })}
        >
          Quitar producto
        </Button>
        <div className="form-footer">
          <Button block type="submit">Guardar</Button>
        </div>
      </form>
    </div>
  );
}
