import {act, cleanup, fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {api} from '../api'
import AddQuoteDialog from './AddQuoteDialog'
import Sidebar from './Sidebar'
import QuotesList from './QuotesList'

const catalog = {
  tones: [{ id: 101, name: 'Funny' }, { id: 102, name: 'Insightful' }],
  themes: [{ id: 101, name: 'Human nature' }, { id: 202, name: 'Art & beauty' }],
  forms: [{ id: 301, name: 'Metaphor' }, { id: 302, name: 'Verse' }],
  sources: [{ id: 401, name: 'Play' }, { id: 402, name: 'Book' }],
}
for (const options of Object.values(catalog)) {
  for (const option of options) option.description = `Scope of ${option.name}`
}
const author = { id: 7, fullName: 'Test Author' }
const quote = {
  id: 42, text: 'A categorized quote', author, date: '2020-01-02',
  location: 'Act 1', primaryReference: 'Page 2', secondaryReference: 'Folio 3',
  ...catalog,
}
const allSelections = {
  toneIds: [101, 102], themeIds: [101, 202], formIds: [301, 302], sourceIds: [401, 402],
}
const noSelections = { toneIds: [], themeIds: [], formIds: [], sourceIds: [] }

function quotePage(content) {
  return {content, page: {number: 0, size: 20, totalElements: content.length, totalPages: content.length ? 1 : 0}}
}

beforeEach(() => {
  vi.spyOn(api.characters, 'list').mockResolvedValue([])
  vi.spyOn(api.characters, 'listPage').mockResolvedValue({
    content: [], page: {number: 0, size: 10, totalElements: 0, totalPages: 0},
  })
  vi.spyOn(api.authors, 'list').mockResolvedValue([author])
  vi.spyOn(api.authors, 'listPage').mockResolvedValue({
    content: [author], page: {number: 0, size: 10, totalElements: 1, totalPages: 1},
  })
  vi.spyOn(api.authors, 'get').mockResolvedValue(author)
  vi.spyOn(api.categories, 'list').mockResolvedValue(catalog)
  vi.spyOn(api.quotes, 'listPage').mockResolvedValue(quotePage([quote]))
  vi.spyOn(api.quotes, 'create').mockResolvedValue(quote)
  vi.spyOn(api.quotes, 'update').mockResolvedValue(quote)
  vi.spyOn(api.quotes, 'delete').mockResolvedValue(true)
  // jsdom does not implement the native modal dialog methods.
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function renderForm(props = {}) {
  const callbacks = {
    onClose: vi.fn(), onCreated: vi.fn(), onUpdated: vi.fn(), onAuthorCreated: vi.fn(),
  }
  render(<AddQuoteDialog initialAuthorId={7} {...callbacks} {...props} />)
  return callbacks
}

async function ready() {
  await screen.findByText('Tone')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save quote' }).disabled).toBe(false))
  for (const summary of document.querySelectorAll('.quote-category-group > summary')) {
    fireEvent.click(summary)
  }
}

describe('quote category editing', () => {
  it('searches quote text as an exact phrase and location as a regular Google query', async () => {
    renderForm({quote})
    await ready()

    const textSearch = screen.getByRole('link', {name: 'Search Google for quote text'})
    const locationSearch = screen.getByRole('link', {name: 'Search Google for location'})
    expect(new URL(textSearch.href).searchParams.get('q')).toBe('"A categorized quote"')
    expect(new URL(locationSearch.href).searchParams.get('q')).toBe('Act 1')
    expect(textSearch.target).toBe('_blank')
    expect(textSearch.rel).toBe('noopener noreferrer')

    fireEvent.change(screen.getByLabelText('Quote text *'), {target: {value: 'New exact phrase'}})
    fireEvent.change(screen.getByLabelText('Location'), {target: {value: 'Chapter 2, Scene 3'}})
    expect(new URL(textSearch.href).searchParams.get('q')).toBe('"New exact phrase"')
    expect(new URL(locationSearch.href).searchParams.get('q')).toBe('Chapter 2, Scene 3')
    expect(textSearch.querySelector('img').getAttribute('src')).toBe('/google.svg')
    expect(textSearch.textContent).toBe('')
  })

  it('disables Google searches when the corresponding draft field is empty', async () => {
    renderForm()
    await ready()

    for (const label of ['quote text', 'location']) {
      const link = screen.getByLabelText(`Search Google for ${label}`)
      expect(link.hasAttribute('href')).toBe(false)
      expect(link.getAttribute('aria-disabled')).toBe('true')
    }
  })

  it('updates both reference icons from the draft without changing saved reference fields', async () => {
    const primaryReference = 'https://example.com/primary'
    const secondaryReference = 'http://example.com/secondary'
    renderForm({quote: {...quote, primaryReference, secondaryReference}})
    await ready()
    const [primary, secondary] = screen.getAllByRole('link', {name: 'Open source in a new tab'})
    expect(primary.getAttribute('href')).toBe(`${primaryReference}#:~:text=A%20categorized%20quote`)
    expect(secondary.getAttribute('href')).toBe(`${secondaryReference}#:~:text=A%20categorized%20quote`)
    fireEvent.change(screen.getByLabelText('Quote text *'), {target: {value: 'New, draft!'}})
    expect(primary.getAttribute('href')).toBe(`${primaryReference}#:~:text=New%2C%20draft%21`)
    expect(secondary.getAttribute('href')).toBe(`${secondaryReference}#:~:text=New%2C%20draft%21`)
    fireEvent.change(screen.getByLabelText('Secondary reference'), {target: {value: `${secondaryReference}#section`}})
    expect(secondary.getAttribute('href')).toBe(`${secondaryReference}#section`)
    expect(screen.getByLabelText('Primary reference').value).toBe(primaryReference)
    fireEvent.click(screen.getByRole('button', {name: 'Save quote'}))
    await waitFor(() => expect(api.quotes.update).toHaveBeenCalledWith(42, expect.objectContaining({
      text: 'New, draft!', primaryReference, secondaryReference: `${secondaryReference}#section`,
    })))
  })

  it.each([undefined, quote])('keeps create/edit actions out of the header', async (existingQuote) => {
    renderForm({quote: existingQuote})
    await ready()
    expect(screen.queryByRole('group', {name: 'Quote review actions'})).toBeNull()
    expect(screen.getByRole('button', {name: 'Save quote'}).closest('.dialog-header')).toBeNull()
  })

  it('uses compact required labels and field guidance on hover', async () => {
    renderForm()
    await ready()
    expect(screen.queryByText('Quote text and author are required. Other fields are optional.')).toBeNull()
    expect(screen.queryByText('The fictional speaker, if any. The writer is still the author.')).toBeNull()
    for (const name of ['Quote text *', 'Author *']) {
      expect(screen.getByLabelText(name).required).toBe(true)
    }
    for (const name of ['Quote text *', 'Author *', 'Character', 'Date', 'Location', 'Primary reference', 'Secondary reference']) {
      const input = screen.getByLabelText(name)
      expect(document.querySelector(`label[for="${input.id}"]`).title).not.toBe('')
    }
    expect(screen.getByText('Character').title).toBe('The fictional speaker, if any. The writer is still the author.')
  })

  it('starts every category collapsed, showing saved counts, and preserves selections across toggles', async () => {
    renderForm({quote})
    await screen.findByText('Tone')
    const groups = [...document.querySelectorAll('.quote-category-group')]
    expect(groups).toHaveLength(4)
    for (const group of groups) {
      expect(group.open).toBe(false)
      expect(group.querySelector('summary').textContent).toContain('(2 selected)')
    }
    fireEvent.click(groups[0].querySelector('summary'))
    expect(groups[0].open).toBe(true)
    expect(groups.slice(1).every((group) => !group.open)).toBe(true)
    fireEvent.click(screen.getByRole('checkbox', {name: 'Funny'}))
    fireEvent.click(groups[0].querySelector('summary'))
    expect(groups[0].open).toBe(false)
    expect(groups[0].querySelector('summary').textContent).toContain('(1 selected)')
    fireEvent.click(groups[0].querySelector('summary'))
    expect(screen.getByRole('checkbox', {name: 'Funny'}).checked).toBe(false)
    expect(screen.getByRole('checkbox', {name: 'Insightful'}).checked).toBe(true)
    fireEvent.click(screen.getByRole('button', {name: 'Clear tone selections'}))
    fireEvent.click(groups[0].querySelector('summary'))
    expect(groups[0].querySelector('summary').textContent).toContain('(0 selected)')
    fireEvent.click(screen.getByRole('button', {name: 'Save quote'}))
    await waitFor(() => expect(api.quotes.update).toHaveBeenCalledWith(42,
      expect.objectContaining({...allSelections, toneIds: []})))
  })

  it('uses backend descriptions as hover text and accessible checkbox descriptions', async () => {
    renderForm()
    await ready()
    for (const options of Object.values(catalog)) {
      for (const option of options) {
        const checkbox = screen.getByRole('checkbox', { name: option.name })
        expect(checkbox.closest('label').title).toBe(option.description)
        expect(document.getElementById(checkbox.getAttribute('aria-describedby')).textContent).toBe(option.description)
      }
    }
  })

  it('still works with an older backend response that has no descriptions', async () => {
    api.categories.list.mockResolvedValue(Object.fromEntries(Object.entries(catalog).map(([key, options]) => [
      key, options.map(({ id, name }) => ({ id, name })),
    ])))
    renderForm()
    await ready()
    const checkbox = screen.getByRole('checkbox', { name: 'Funny' })
    expect(checkbox.closest('label').hasAttribute('title')).toBe(false)
    expect(checkbox.hasAttribute('aria-describedby')).toBe(false)
  })

  it('creates a quote with multiple optional selections in every dimension', async () => {
    const callbacks = renderForm()
    await ready()
    fireEvent.change(screen.getByLabelText('Quote text *'), { target: { value: 'New quote' } })
    for (const options of Object.values(catalog)) {
      for (const option of options) fireEvent.click(screen.getByRole('checkbox', { name: option.name }))
    }
    expect(screen.getAllByRole('group', { name: /2 selected/ })).toHaveLength(4)
    fireEvent.click(screen.getByRole('button', { name: 'Save quote' }))
    await waitFor(() => expect(callbacks.onCreated).toHaveBeenCalledWith(quote))
    expect(api.quotes.create).toHaveBeenCalledWith({
      text: 'New quote', authorId: 7, characterId: null, date: null, location: null,
      primaryReference: null, secondaryReference: null, misattributed: false, paraphrased: false, ...allSelections,
    })
    expect(api.quotes.update).not.toHaveBeenCalled()
  })

  it('allows creating a quote without any selections', async () => {
    renderForm()
    await ready()
    fireEvent.change(screen.getByLabelText('Quote text *'), { target: { value: 'Plain quote' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save quote' }))
    await waitFor(() => expect(api.quotes.create).toHaveBeenCalledWith(expect.objectContaining(noSelections)))
  })

  it('creates and replaces attribution flags while defaulting them to false', async () => {
    const callbacks = renderForm()
    await ready()
    fireEvent.change(screen.getByLabelText('Quote text *'), {target: {value: 'Flagged quote'}})
    fireEvent.click(screen.getByRole('checkbox', {name: 'Misattributed'}))
    fireEvent.click(screen.getByRole('checkbox', {name: 'Paraphrased'}))
    fireEvent.click(screen.getByRole('button', {name: 'Save quote'}))
    await waitFor(() => expect(callbacks.onCreated).toHaveBeenCalled())
    expect(api.quotes.create).toHaveBeenCalledWith(expect.objectContaining({
      misattributed: true, paraphrased: true,
    }))
    fireEvent.click(screen.getByRole('button', {name: 'Cancel'}))

    renderForm({quote: {...quote, misattributed: true, paraphrased: true}})
    await ready()
    expect(screen.getByRole('checkbox', {name: 'Misattributed'}).checked).toBe(true)
    expect(screen.getByRole('checkbox', {name: 'Paraphrased'}).checked).toBe(true)
    fireEvent.click(screen.getByRole('checkbox', {name: 'Misattributed'}))
    fireEvent.click(screen.getByRole('button', {name: 'Save quote'}))
    await waitFor(() => expect(api.quotes.update).toHaveBeenCalledWith(42,
      expect.objectContaining({misattributed: false, paraphrased: true})))
  })

  it('prefills and preserves all categories when only scalar fields change', async () => {
    const callbacks = renderForm({ quote })
    await ready()
    expect([...document.querySelectorAll('.quote-category-option input')].every((input) => input.checked)).toBe(true)
    fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Act 2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save quote' }))
    await waitFor(() => expect(callbacks.onUpdated).toHaveBeenCalledWith(quote))
    expect(api.quotes.update).toHaveBeenCalledWith(42, {
      text: quote.text, authorId: 7, characterId: null, date: quote.date, location: 'Act 2', primaryReference: quote.primaryReference,
      secondaryReference: quote.secondaryReference, misattributed: false, paraphrased: false,
      ...allSelections,
    })
  })

  it('deselects individual categories and clears each dimension explicitly', async () => {
    renderForm({ quote })
    await ready()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Funny' }))
    expect(screen.getByRole('checkbox', { name: 'Funny' }).checked).toBe(false)
    expect(screen.getByRole('checkbox', { name: 'Insightful' }).checked).toBe(true)
    for (const dimension of ['tone', 'theme', 'form', 'source']) {
      fireEvent.click(screen.getByRole('button', { name: `Clear ${dimension} selections` }))
    }
    expect(screen.getAllByRole('checkbox').every((input) => !input.checked)).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Save quote' }))
    await waitFor(() => expect(api.quotes.update).toHaveBeenCalledWith(42, expect.objectContaining(noSelections)))
  })

  it('blocks save during catalog loading and retries failures without losing the draft', async () => {
    let resolveCatalog
    api.categories.list.mockRejectedValueOnce(new Error('Service unavailable'))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveCatalog = resolve }))
    renderForm({ quote })
    await screen.findByRole('button', { name: 'Retry loading categories' })
    expect(screen.getByRole('alert').textContent).toContain('Service unavailable')
    expect(screen.getByRole('button', { name: 'Save quote' }).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Quote text *'), { target: { value: 'Kept draft' } })
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading categories' }))
    expect(screen.getByText('Loading categories...')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Save quote' }).disabled).toBe(true)
    await act(async () => resolveCatalog(catalog))
    await ready()
    expect(screen.getByLabelText('Quote text *').value).toBe('Kept draft')
    expect([...document.querySelectorAll('.quote-category-option input')].every((input) => input.checked)).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Save quote' }))
    await waitFor(() => expect(api.quotes.update).toHaveBeenCalledWith(42,
      expect.objectContaining({ text: 'Kept draft', ...allSelections })))
  })

  it('keeps selections and entered values after a rejected write', async () => {
    api.quotes.update.mockRejectedValueOnce(new Error('Unknown toneIds'))
    renderForm({ quote })
    await ready()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Funny' }))
    fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Kept location' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save quote' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Unknown toneIds')
    expect(screen.getByLabelText('Location').value).toBe('Kept location')
    expect(screen.getByRole('checkbox', { name: 'Funny' }).checked).toBe(false)
    expect(screen.getByRole('checkbox', { name: 'Insightful' }).checked).toBe(true)
    expect(screen.getByRole('button', { name: 'Save quote' }).disabled).toBe(false)
  })

  it('preserves selections while creating and selecting a new author', async () => {
    const newAuthor = { id: 8, fullName: 'New Author', dateOfBirth: '1950-01-01' }
    vi.spyOn(api.authors, 'create').mockResolvedValue(newAuthor)
    const callbacks = renderForm({ quote })
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Add new author' }))
    fireEvent.change(screen.getByLabelText('Full name *'), { target: { value: newAuthor.fullName } })
    fireEvent.change(screen.getByLabelText('Date of birth *'), { target: { value: newAuthor.dateOfBirth } })
    fireEvent.click(screen.getByRole('button', { name: 'Save author' }))
    await screen.findByText('Author added and selected.')
    expect(callbacks.onAuthorCreated).toHaveBeenCalledWith(newAuthor)
    expect([...document.querySelectorAll('.quote-category-option input')].every((input) => input.checked)).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Save quote' }))
    await waitFor(() => expect(api.quotes.update).toHaveBeenCalledWith(42,
      expect.objectContaining({ authorId: 8, ...allSelections })))
  })

  it('does not discard categories missing from a stale catalog', async () => {
    api.categories.list.mockResolvedValue({ ...catalog, tones: [catalog.tones[0]] })
    renderForm({ quote })
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Save quote' }))
    expect((await screen.findByRole('alert')).textContent).toContain('no longer in the catalog')
    expect(api.quotes.update).not.toHaveBeenCalled()
  })

  it('cancels without writing or changing the original quote', async () => {
    const callbacks = renderForm({ quote })
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Clear tone selections' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(callbacks.onClose).toHaveBeenCalled()
    expect(quote.tones).toHaveLength(2)
    expect(api.quotes.update).not.toHaveBeenCalled()
  })

  it('closes from the header without saving the draft', async () => {
    const callbacks = renderForm({quote})
    await ready()
    const close = screen.getByRole('button', {name: 'Close quote form'})
    expect(close.closest('.dialog-header')).toBeTruthy()
    expect(close.title).toBe('Close quote form')
    fireEvent.click(close)
    expect(callbacks.onClose).toHaveBeenCalledTimes(1)
    expect(api.quotes.update).not.toHaveBeenCalled()
  })

  it('disables header closing while saving and while a nested author form is open', async () => {
    let resolveSave
    api.quotes.update.mockReturnValueOnce(new Promise((resolve) => { resolveSave = resolve }))
    const callbacks = renderForm({quote})
    await ready()
    const close = screen.getByRole('button', {name: 'Close quote form'})
    fireEvent.click(screen.getByRole('button', {name: 'Add new author'}))
    expect(close.disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', {name: 'Close author form'}))
    expect(close.disabled).toBe(false)
    expect(callbacks.onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', {name: 'Save quote'}))
    expect(close.disabled).toBe(true)
    fireEvent.click(close)
    expect(callbacks.onClose).not.toHaveBeenCalled()
    await act(async () => resolveSave(quote))
    expect(callbacks.onUpdated).toHaveBeenCalledWith(quote)
  })
})

describe('category display on quote cards', () => {
  it('lets the sidebar select category filters independently of authors', async () => {
    const onCategoryIdsChange = vi.fn()
    const emptySelections = { toneIds: [], themeIds: [], formIds: [], sourceIds: [] }
    const { rerender } = render(
      <Sidebar
        selectedAuthorId={null}
        selectedCategoryIds={emptySelections}
        onAuthorSelect={vi.fn()}
        onCategoryIdsChange={onCategoryIdsChange}
      />,
    )
    fireEvent.click(await screen.findByText('Tone'))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Funny' }))
    const selected = { ...emptySelections, toneIds: [101] }
    expect(onCategoryIdsChange).toHaveBeenLastCalledWith(selected)
    rerender(
      <Sidebar
        selectedAuthorId={null}
        selectedCategoryIds={selected}
        onAuthorSelect={vi.fn()}
        onCategoryIdsChange={onCategoryIdsChange}
      />,
    )
    expect(screen.queryByRole('button', { name: 'All authors' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Test Author' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Clear tone' }))
    expect(onCategoryIdsChange).toHaveBeenLastCalledWith(emptySelections)
  })

  it('loads category-filtered quotes without requiring an author or text query', async () => {
    const categoryIds = { toneIds: [101], themeIds: [], formIds: [], sourceIds: [] }
    render(<QuotesList categoryIds={categoryIds} />)
    await screen.findByRole('button', { name: /A categorized quote/ })
    expect(api.quotes.listPage).toHaveBeenCalledWith(null, '', categoryIds, {page: 0, size: 20})
  })

  it('shows category labels in expanded details for public all-author search results', async () => {
    render(<QuotesList query="categorized" />)
    const row = await screen.findByRole('button', { name: /A categorized quote/ })
    expect(screen.queryByRole('list', { name: 'Tone' })).toBeNull()
    fireEvent.click(row)
    for (const [label, key] of [['Tone', 'tones'], ['Theme', 'themes'], ['Form', 'forms'], ['Source', 'sources']]) {
      const tags = within(screen.getByRole('list', { name: label })).getAllByRole('listitem')
      expect(tags.map((tag) => tag.firstChild.textContent)).toEqual(catalog[key].map((option) => option.name))
      expect(tags.map((tag) => tag.title)).toEqual(catalog[key].map((option) => option.description))
      for (const tag of tags) expect(tag.textContent).toContain(tag.title)
    }
    expect(screen.queryByRole('button', { name: 'Edit quote' })).toBeNull()
    expect(api.categories.list).not.toHaveBeenCalled()
  })

  it('keeps uncategorized quote details free of empty category groups', async () => {
    api.quotes.listPage.mockResolvedValue(quotePage([{ ...quote, tones: [], themes: [], forms: [], sources: [] }]))
    render(<QuotesList authorId={7} />)
    fireEvent.click(await screen.findByRole('button', { name: /A categorized quote/ }))
    expect(screen.getByText('Act 1')).toBeTruthy()
    for (const label of ['Tone', 'Theme', 'Form', 'Source']) {
      expect(screen.queryByRole('list', { name: label })).toBeNull()
    }
  })

  it('opens a categorized quote for editing from the card and preserves selections on save', async () => {
    render(<QuotesList authorId={7} isEditor onAuthorCreated={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Edit quote' }))
    await ready()
    expect([...document.querySelectorAll('.quote-category-option input')].every((input) => input.checked)).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Save quote' }))
    await screen.findByText('Quote updated.')
    expect(api.quotes.update).toHaveBeenCalledWith(42, expect.objectContaining(allSelections))
    await waitFor(() => expect(api.quotes.listPage).toHaveBeenCalledTimes(2))
  })
})
