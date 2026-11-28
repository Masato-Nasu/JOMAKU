import {create, read, options, json} from '../../../service';
export function onRequest({request, params}: {request: Request; params: {path?: string[]}}) {
  const parts = params.path || [];
  if (request.method === 'OPTIONS') return options(request);
  if (request.method === 'POST' && !parts.length) return create(request);
  if (request.method === 'GET' && parts.length === 1) return read(request, parts[0]);
  return json(request, {error:'リンクが正しくありません。'}, 404);
}
