import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  timeout: 120000, // 2 min for AI detection
})

export async function uploadPdf(file, onProgress) {
  const form = new FormData()
  form.append('file', file)
  const res = await api.post('/upload', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: onProgress,
  })
  return res.data
}

export async function getStatus(pidId) {
  const res = await api.get(`/status/${pidId}`)
  return res.data
}

export async function getDetections(pidId) {
  const res = await api.get(`/detections/${pidId}`)
  return res.data
}

export async function saveCorrection(pidId, correction) {
  const res = await api.post(`/corrections/${pidId}`, correction)
  return res.data
}

export async function redetect(pidId) {
  const res = await api.post(`/redetect/${pidId}`)
  return res.data
}

export async function queryPid(pidId, question) {
  const res = await api.post(`/query/${pidId}`, { question })
  return res.data
}

export async function getDemos() {
  const res = await api.get('/demos')
  return res.data
}

export async function getDemoDetections(demoId) {
  const res = await api.get(`/demos/${demoId}/detections`)
  return res.data
}

export async function addElementByRegion(pidId, bbox, elementType = 'valve', threshold = null, templateName = null) {
  const res = await api.post(`/add-element/${pidId}`, {
    bbox, element_type: elementType,
    ...(threshold && { threshold }),
    ...(templateName && { template_name: templateName }),
  })
  return res.data
}

export async function getTemplates(pidId) {
  const res = await api.get(`/templates/${pidId}`)
  return res.data
}

export async function deleteElements(pidId, elementIds) {
  const res = await api.post(`/delete-elements/${pidId}`, { element_ids: elementIds })
  return res.data
}

export async function identifyRegion(pidId, bbox, elementType = 'valve') {
  const res = await api.post(`/identify-region/${pidId}`, {
    bbox, element_type: elementType,
  })
  return res.data
}

export async function saveCustomTemplate(pidId, bbox, name, category = 'valve') {
  const res = await api.post(`/save-custom-template/${pidId}`, {
    bbox, name, category,
  })
  return res.data
}

export async function reclassifyElements(pidId, fromSubtype, toTemplateName) {
  const res = await api.post(`/reclassify-elements/${pidId}`, {
    from_subtype: fromSubtype,
    to_template_name: toTemplateName,
  })
  return res.data
}

export async function tightenBbox(pidId, elementId, expand = 1.3) {
  const res = await api.post(`/tighten-bbox/${pidId}`, {
    element_id: elementId, expand,
  })
  return res.data
}

export function getExportUrl(pidId, listType) {
  return `/api/export/${pidId}/${listType}`
}

export function getTilesUrl(pidId) {
  return `/tiles/uploads/${pidId}/tiles/output.dzi`
}

export function getDemoTilesUrl(demoId) {
  return `/tiles/demos/${demoId}/tiles/output.dzi`
}
