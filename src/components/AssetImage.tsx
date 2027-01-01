import React, { createContext, useContext, useEffect, useState } from 'react';
import { fetchProjectAssetBlob } from '../lib/api';

export interface AssetAccess {
  workerUrl: string;
  token?: string;
  projectId: string;
}

export const AssetContext = createContext<AssetAccess>({ workerUrl: '', projectId: '' });

// Asset ids are content hashes, so a fetched image never goes stale
const cache = new Map<string, string>();
const pending = new Map<string, Promise<string>>();

export function resolveImage(value: string, access: AssetAccess): Promise<string> {
  if (!value.startsWith('asset:')) return Promise.resolve(value);
  const id = value.slice(6);
  const done = cache.get(id);
  if (done) return Promise.resolve(done);
  let job = pending.get(id);
  if (!job) {
    job = fetchProjectAssetBlob(access.workerUrl, access.token ?? '', access.projectId, id)
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        cache.set(id, url);
        return url;
      })
      .finally(() => pending.delete(id));
    pending.set(id, job);
  }
  return job;
}

export function useImageSrc(value?: string): string | undefined {
  const access = useContext(AssetContext);
  const direct = value?.startsWith('asset:') ? cache.get(value.slice(6)) : value;
  const [loaded, setLoaded] = useState<{ value?: string; src?: string }>({});
  useEffect(() => {
    if (!value || direct) return;
    let alive = true;
    resolveImage(value, access)
      .then((src) => alive && setLoaded({ value, src }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [value, direct, access.token, access.projectId]);
  return direct ?? (loaded.value === value ? loaded.src : undefined);
}

export const AssetImg: React.FC<React.ImgHTMLAttributes<HTMLImageElement>> = ({ src, ...props }) => {
  const resolved = useImageSrc(src);
  return resolved ? <img {...props} src={resolved} /> : <span className={props.className} />;
};
