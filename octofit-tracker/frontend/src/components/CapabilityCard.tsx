import { useEffect, useState, type ReactNode } from 'react';

type Props<T> = {
  title: string;
  description: string;
  path: string;
  emptyText: string;
  loader: (path: string) => Promise<T>;
  getItems: (data: T) => unknown[];
  renderItem: (item: unknown, index: number) => ReactNode;
};

export function CapabilityCard<T>({ title, description, path, emptyText, loader, getItems, renderItem }: Props<T>) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [items, setItems] = useState<unknown[]>([]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    loader(path)
      .then((data) => {
        if (active) setItems(getItems(data));
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(requestError instanceof Error ? requestError.message : 'Request failed');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [path, loader]);

  return (
    <section className="card h-100">
      <div className="card-body">
        <h2 className="h4">{title}</h2>
        <p>{description}</p>
        {loading && <p role="status">Loading {title.toLowerCase()}...</p>}
        {!loading && error && <p role="alert">Unable to load {title.toLowerCase()}: {error}</p>}
        {!loading && !error && items.length === 0 && <p>{emptyText}</p>}
        {!loading && !error && items.length > 0 && (
          <ul className="list-group">
            {items.map((item, index) => (
              <li className="list-group-item" key={index}>{renderItem(item, index)}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}