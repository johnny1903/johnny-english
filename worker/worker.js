// Cloudflare Worker: lấy phụ đề cho link do người dùng thêm khi app chạy trên GitHub Pages.
import { getVideo } from '../shared/youtube.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const allowed = env.ALLOWED_ORIGIN || '*';
    const headers = {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': allowed,
    };
    if (url.pathname !== '/api/video') return new Response('{}', { status: 404, headers });
    try {
      const video = await getVideo(url.searchParams.get('id') ?? '');
      return new Response(JSON.stringify(video), { headers });
    } catch (error) {
      return new Response(JSON.stringify({ error: error.code ?? 'unknown', message: error.message }), { status: 422, headers });
    }
  },
};
