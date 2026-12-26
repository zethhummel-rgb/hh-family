import {useEffect,useState} from 'react';
import type {NoticeImage} from '../NoticeCard';
import type {GetAdminClient} from './api';
import {isNoticeImagePath, noticeImageBucket, noticeImageExtension, noticeImageMaxBytes} from '../noticeImages';

export type DraftFields = {title: string; body: string; image_path: string | null; image_alt: string | null};

export function canPublishDraft(fields: DraftFields) {
  return fields.image_path ? !!fields.image_alt?.trim() : !!(fields.title.trim() && fields.body.trim());
}

export function useSavedArtwork(getClient: GetAdminClient, imagePath: string | null, id: string, alt: string | null, updatedAt: string, enabled: boolean): NoticeImage | undefined {
  const [image, setImage] = useState<{path: string; updatedAt: string; url?: string; state?: 'error'}>();
  const usablePath = isNoticeImagePath(imagePath, id) ? imagePath : null;
  useEffect(() => {
    if (!usablePath || !enabled) return;
    let active = true;
    let url: string | undefined;
    async function load() {
      try {
        const client = await getClient();
        if (!active || !usablePath) return;
        const result = await client.storage.from(noticeImageBucket).download(usablePath);
        if (!active) return;
        if (result.error || !result.data || !result.data.size || result.data.size > noticeImageMaxBytes || !noticeImageExtension(result.data.type)) throw Error('Image unavailable');
        url = URL.createObjectURL(result.data);
        setImage({path: usablePath, updatedAt, url});
      } catch {
        if (active && usablePath) setImage({path: usablePath, updatedAt, state: 'error'});
      }
    }
    void load();
    return () => {active = false;if (url) URL.revokeObjectURL(url);};
  }, [getClient, usablePath, updatedAt, enabled]);
  if (!imagePath || !alt) return undefined;
  if (image?.path === usablePath && image.updatedAt === updatedAt) return {...image, alt};
  return {alt, state: usablePath ? 'loading' : 'error'};
}
