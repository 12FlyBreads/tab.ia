import { NextResponse } from 'next/server';
import { logServerError } from '../../utils/serverLogger';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    const data = await request.formData();
    const file = data.get('file');
    const body = new FormData();
    if (file instanceof File) body.append('file', file, file.name);
    const youtubeSource = data.get('youtube_source');
    if (typeof youtubeSource === 'string' && youtubeSource.trim()) body.append('youtube_source', youtubeSource.trim());
    const youtubePreviewId = data.get('youtube_preview_id');
    if (typeof youtubePreviewId === 'string' && youtubePreviewId) body.append('youtube_preview_id', youtubePreviewId);
    if (!(file instanceof File) && typeof youtubeSource !== 'string' && typeof youtubePreviewId !== 'string') return NextResponse.json({ error: 'Envie um arquivo ou informe o YouTube.' }, { status: 400 });
    const startSeconds = data.get('start_seconds');
    const endSeconds = data.get('end_seconds');
    if (typeof startSeconds === 'string') body.append('start_seconds', startSeconds);
    if (typeof endSeconds === 'string') body.append('end_seconds', endSeconds);
    const danmonSettings = data.get('danmon_settings');
    if (typeof danmonSettings === 'string') body.append('danmon_settings', danmonSettings);
    const inferenceSettings = data.get('inference_settings');
    if (typeof inferenceSettings === 'string') body.append('inference_settings', inferenceSettings);
    const baseUrl = process.env.PYTHON_API_URL || 'http://127.0.0.1:8000';
    const upstream = await fetch(`${baseUrl}/jobs`, { method: 'POST', body, cache: 'no-store' });
    const result = await upstream.json();
    if (!upstream.ok && result.detail) return NextResponse.json({ error: result.detail }, { status: upstream.status });
    return NextResponse.json(result, { status: upstream.status });
  } catch (error) {
    logServerError('Falha ao encaminhar job para o serviço Python', error);
    return NextResponse.json({ error: 'Não foi possível conectar ao serviço Python. Verifique se a API está ativa.' }, { status: 503 });
  }
}
