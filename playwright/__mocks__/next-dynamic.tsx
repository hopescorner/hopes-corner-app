import React, { lazy, Suspense } from 'react';

export default function dynamic(
  loader: () => Promise<any>,
  options?: { loading?: () => React.ReactNode }
) {
  const LazyComponent = lazy(async () => {
    const mod = await loader();
    return { default: mod.default ?? mod };
  });

  return function DynamicComponent(props: any) {
    const fallback = options?.loading ? options.loading() : null;
    return (
      <Suspense fallback={fallback}>
        <LazyComponent {...props} />
      </Suspense>
    );
  };
}
