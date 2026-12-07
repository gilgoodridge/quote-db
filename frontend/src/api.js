import {validateCategoryCatalog} from './quoteCategories.js'

const API_BASE = (import.meta.env?.VITE_API_URL || '/api').replace(/\/+$/, '')

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'include',
  })

  if (!response.ok) {
    const message = await response.text()
    let problem
    if (response.headers.get('Content-Type')?.split(';')[0].trim() === 'application/problem+json') {
      try {
        problem = JSON.parse(message)
      } catch {
        // Keep malformed problem responses visible as the original response text.
        problem = null
      }
    }
    const error = new Error(
      `Request failed (${response.status}): ${problem?.detail || message || response.statusText || 'Unknown error'}`,
    )
    error.status = response.status
    if (typeof problem?.code === 'string') error.code = problem.code
    if (typeof problem?.type === 'string') error.type = problem.type
    throw error
  }

  return response
}

async function requestJson(path, options) {
  const response = options?.method
    ? await requestWithCsrf(path, options)
    : await request(path, options)
  const body = await response.text()

  try {
    return JSON.parse(body)
  } catch {
    throw new Error(`Request succeeded but returned invalid JSON: ${body || 'Empty response'}`)
  }
}

function validatePage(result) {
  const page = result?.page
  if (
    !Array.isArray(result?.content) ||
    !Number.isSafeInteger(page?.number) || page.number < 0 ||
    !Number.isSafeInteger(page?.size) || page.size < 1 ||
    !Number.isSafeInteger(page?.totalElements) || page.totalElements < 0 ||
    !Number.isSafeInteger(page?.totalPages) || page.totalPages < 0
  ) {
    throw new Error('The list endpoint returned an invalid paginated response')
  }
  return result
}

async function listAll(fetchPage) {
  const items = []
  let number = 0
  let result
  do {
    result = await fetchPage(number)
    if (result.page.number !== number) {
      throw new Error('The list endpoint returned an unexpected page number')
    }
    items.push(...result.content)
    number += 1
  } while (number < result.page.totalPages)
  return items
}

async function requestWithCsrf(path, { method, headers = {}, body } = {}) {
  const csrfResponse = await request('/auth/csrf')
  const csrf = await csrfResponse.json()

  if (
    typeof csrf.token !== 'string' ||
    !csrf.token ||
    typeof csrf.headerName !== 'string' ||
    !csrf.headerName
  ) {
    throw new Error('The CSRF endpoint returned an invalid token or header name')
  }

  return request(path, {
    method,
    headers: { ...headers, [csrf.headerName]: csrf.token },
    ...(body === undefined ? {} : { body }),
  })
}

export function getGoogleOAuthStartUrl(
  apiBase = API_BASE,
  frontendOrigin = window.location.origin,
) {
  const backendOrigin = new URL(apiBase, frontendOrigin).origin
  return `${backendOrigin}/oauth2/authorization/google`
}

export function getLoginReturnState(href) {
  const url = new URL(href)
  const hasLoginParameter = url.searchParams.has('login')
  const failed = url.searchParams.get('login') === 'error'
  url.searchParams.delete('login')

  return {
    hasLoginParameter,
    failed,
    cleanedUrl: `${url.pathname}${url.search}${url.hash}`,
  }
}

export const api = {
  ai: {
    lookup: (type, context) => requestJson('/ai/lookups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({type, context}),
    }),
  },
  candidateAuthors: {
    pendingCount: async () => (await api.candidateAuthors.listPage({status: 'PENDING', page: 0, size: 1})).page.totalElements,
    listPage: async ({status = 'PENDING', query = '', page = 0, size = 1} = {}) => {
      const params = new URLSearchParams()
      if (status) params.set('status', status)
      if (query.trim()) params.set('query', query.trim())
      params.set('page', page)
      params.set('size', size)
      return validatePage(await requestJson(`/candidate-authors?${params}`))
    },
    get: (id) => requestJson(`/candidate-authors/${id}`),
    update: (id, data) => requestJson(`/candidate-authors/${id}`, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(data),
    }),
    promote: (id, data) => requestJson(`/candidate-authors/${id}/promote`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(data),
    }),
    link: (id, publishedAuthorId) => requestJson(`/candidate-authors/${id}/link`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({publishedAuthorId}),
    }),
    snoozeQuotes: (id) => requestJson(`/candidate-authors/${id}/snooze-quotes`, {method: 'POST'}),
    reject: (id) => requestJson(`/candidate-authors/${id}/reject`, {method: 'POST'}),
  },
  candidateQuotes: {
    pendingCount: async () => (await api.candidateQuotes.listPage({status: 'PENDING', page: 0, size: 1})).page.totalElements,
    snoozedCount: async () => (await api.candidateQuotes.listPage({status: 'SNOOZED', page: 0, size: 1})).page.totalElements,
    listPage: async ({status = 'PENDING', candidateAuthorId, page = 0, size = 1} = {}) => {
      const params = new URLSearchParams({status, page, size})
      if (candidateAuthorId != null) params.set('candidateAuthorId', candidateAuthorId)
      return validatePage(await requestJson(`/candidate-quotes?${params}`))
    },
    update: (id, data) => requestJson(`/candidate-quotes/${id}`, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(data),
    }),
    promote: (id, data) => requestJson(`/candidate-quotes/${id}/promote`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(data),
    }),
  },
  categories: {
    list: async () => validateCategoryCatalog(await requestJson('/categories')),
  },
  auth: {
    me: () => requestJson('/auth/me'),
    logout: () => requestWithCsrf('/auth/logout', { method: 'POST' }),
  },
  characters: {
    list: (query = '') => listAll((page) => api.characters.listPage({query, page, size: 100})),
    listPage: async ({query = '', page = 0, size = 20} = {}) => {
      const params = new URLSearchParams()
      if (query.trim()) params.set('query', query.trim())
      params.set('page', page)
      params.set('size', size)
      return validatePage(await requestJson(`/characters?${params}`))
    },
    get: (id) => requestJson(`/characters/${id}`),
    create: (data) => requestJson('/characters', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(data),
    }),
    update: (id, data) => requestJson(`/characters/${id}`, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(data),
    }),
  },
  authors: {
    list: (query = '') => listAll((page) => api.authors.listPage({ query, page, size: 100 })),
    listPage: async ({ query = '', page = 0, size = 20 } = {}) => {
      const params = new URLSearchParams()
      if (query.trim()) params.set('query', query.trim())
      params.set('page', page)
      params.set('size', size)
      return validatePage(await requestJson(`/authors?${params}`))
    },
    get: (id) => requestJson(`/authors/${id}`),
    create: (data) => requestJson('/authors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
    update: (id, data) => requestJson(`/authors/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
    delete: async (id) => {
      await requestWithCsrf(`/authors/${id}`, { method: 'DELETE' })
      return true
    },
  },
  quotes: {
    update: (id, data) => requestJson(`/quotes/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
    delete: async (id, {candidateStatus} = {}) => {
      const params = new URLSearchParams()
      if (candidateStatus != null) params.set('candidateStatus', candidateStatus)
      await requestWithCsrf(`/quotes/${id}${params.size ? `?${params}` : ''}`, { method: 'DELETE' })
      return true
    },
    create: (data) => requestJson('/quotes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
    list: (authorId, query = '', categoryIds = {}, {characterId = null, attributionFilter = 'ALL'} = {}) =>
      listAll((page) => api.quotes.listPage(authorId, query, categoryIds, {
        page, size: 100, characterId, ...(attributionFilter === 'ALL' ? {} : {attributionFilter}),
      })),
    listPage: async (authorId, query = '', categoryIds = {}, {
      page = 0, size = 20, characterId = null, attributionFilter = 'ALL',
    } = {}) => {
      const params = new URLSearchParams()
      if (authorId != null) params.set('authorId', authorId)
      if (characterId != null) params.set('characterId', characterId)
      if (query.trim()) params.set('query', query.trim())
      if (attributionFilter === 'MISATTRIBUTED_ONLY') params.set('misattributed', 'true')
      if (attributionFilter === 'MISATTRIBUTED_EXCLUDED') params.set('misattributed', 'false')
      if (attributionFilter === 'PARAPHRASED_ONLY') params.set('paraphrased', 'true')
      if (attributionFilter === 'PARAPHRASED_EXCLUDED') params.set('paraphrased', 'false')
      for (const field of ['toneIds', 'themeIds', 'formIds', 'sourceIds']) {
        for (const id of categoryIds[field] ?? []) params.append(field, id)
      }
      params.set('page', page)
      params.set('size', size)
      const search = params.toString()
      return validatePage(await requestJson(`/quotes?${search}`))
    },
  },
}
