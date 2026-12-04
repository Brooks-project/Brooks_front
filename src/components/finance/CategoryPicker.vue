<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import type { Category } from '@/types/finance'

const props = withDefaults(defineProps<{
  categories: Category[]
  modelValue: number | null
  emptyLabel?: string
  hideLabel?: boolean
  floatingOptions?: boolean
  disabled?: boolean
}>(), {
  emptyLabel: 'Не выбрана',
})

const emit = defineEmits<{
  'update:modelValue': [value: number | null]
}>()

const inputId = useId()
const listId = `${inputId}-options`

function optionId(index: number) {
  return `${listId}-${index}`
}

const selectedCategoryName = computed(() =>
  props.categories.find((category) => category.id === props.modelValue)?.name ?? '',
)
const categoryQuery = ref('')
const categoryOpen = ref(false)
const activeCategoryIndex = ref(-1)
const categoryInput = ref<HTMLInputElement>()
const floatingStyle = ref<Record<string, string>>()
const categoryOptions = computed(() => {
  const query = categoryQuery.value.trim().toLowerCase()
  return [
    ...props.categories.filter((category) => category.name.toLowerCase().includes(query)),
    { id: null, name: props.emptyLabel },
  ]
})

watch(selectedCategoryName, (name) => {
  if (!categoryOpen.value) categoryQuery.value = name
}, { immediate: true })

watch(categoryOpen, (open, _, onCleanup) => {
  if (!open || !props.floatingOptions) return

  function positionOptions() {
    const rect = categoryInput.value?.getBoundingClientRect()
    if (!rect) return

    const gap = 4
    const spaceBelow = window.innerHeight - rect.bottom - gap
    const spaceAbove = rect.top - gap
    const above = spaceBelow < spaceAbove && spaceBelow < 192
    floatingStyle.value = {
      left: `${rect.left}px`,
      width: `${rect.width}px`,
      top: above ? 'auto' : `${rect.bottom + gap}px`,
      bottom: above ? `${window.innerHeight - rect.top + gap}px` : 'auto',
      maxHeight: `min(12rem, ${Math.max(0, above ? spaceAbove : spaceBelow)}px)`,
    }
  }

  positionOptions()
  window.addEventListener('resize', positionOptions)
  window.addEventListener('scroll', positionOptions, true)
  onCleanup(() => {
    window.removeEventListener('resize', positionOptions)
    window.removeEventListener('scroll', positionOptions, true)
  })
})

function openCategories() {
  categoryQuery.value = ''
  categoryOpen.value = true
  activeCategoryIndex.value = -1
}

function closeCategories(name = selectedCategoryName.value) {
  categoryOpen.value = false
  categoryQuery.value = name
  activeCategoryIndex.value = -1
}

function chooseCategory(option: (typeof categoryOptions.value)[number]) {
  emit('update:modelValue', option.id)
  closeCategories(option.id === null ? '' : option.name)
}

async function handleCategoryKey(event: KeyboardEvent) {
  if (event.isComposing) return
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    categoryOpen.value = true
    const count = categoryOptions.value.length
    const index = activeCategoryIndex.value
    const next = index < 0 && event.key === 'ArrowUp'
      ? count - 1
      : (index + (event.key === 'ArrowDown' ? 1 : -1) + count) % count
    activeCategoryIndex.value = next
    await nextTick()
    document.getElementById(optionId(next))?.scrollIntoView({ block: 'nearest' })
  } else if (event.key === 'Enter' && categoryOpen.value) {
    event.preventDefault()
    const option = categoryOptions.value[activeCategoryIndex.value]
      ?? categoryOptions.value.find(({ id, name }) =>
        id !== null && name.toLowerCase() === categoryQuery.value.trim().toLowerCase())
    if (option) chooseCategory(option)
  } else if (event.key === 'Escape' && categoryOpen.value) {
    event.preventDefault()
    event.stopPropagation()
    closeCategories()
  }
}
</script>

<template>
  <div class="category-picker">
    <label :for="inputId" :class="{ 'visually-hidden': hideLabel }">Категория</label>
    <input
      ref="categoryInput"
      :id="inputId"
      v-model="categoryQuery"
      role="combobox"
      autocomplete="off"
      aria-autocomplete="list"
      :aria-controls="listId"
      :aria-expanded="categoryOpen"
      :aria-activedescendant="categoryOpen && activeCategoryIndex >= 0 ? optionId(activeCategoryIndex) : undefined"
      :placeholder="emptyLabel"
      :disabled="disabled"
      @focus="openCategories"
      @click="!categoryOpen && openCategories()"
      @input="categoryOpen = true; activeCategoryIndex = -1"
      @blur="closeCategories()"
      @keydown="handleCategoryKey"
    >
    <Teleport to="body" :disabled="!floatingOptions">
      <ul v-show="categoryOpen" :id="listId" class="category-options" :class="{ 'floating-options': floatingOptions }" :style="floatingOptions ? floatingStyle : undefined" role="listbox" aria-label="Категории">
        <li
          v-for="(option, index) in categoryOptions"
          :id="optionId(index)"
          :key="option.id ?? 'empty'"
          role="option"
          :aria-selected="option.id === modelValue"
          :class="{ active: index === activeCategoryIndex }"
          @mousedown.prevent
          @click="chooseCategory(option)"
        >{{ option.name }}</li>
        <li v-if="categoryOptions.length === 1 && categoryQuery.trim()" role="presentation">Категории не найдены</li>
      </ul>
    </Teleport>
  </div>
</template>

<style scoped>
.category-picker { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; min-width: 0; }
.category-options {
  position: absolute;
  z-index: 2;
  inset: 100% 0 auto;
  max-height: 12rem;
  overflow-y: auto;
  overflow-wrap: anywhere;
  margin: 4px 0 0;
  padding: 4px;
  list-style: none;
  color: var(--ink);
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 6px;
}
.category-options li { padding: 6px 8px; }
.category-options [role="option"] { cursor: pointer; }
.category-options [role="option"]:hover,
.category-options .active,
.category-options [aria-selected="true"] { color: var(--ink); background: var(--green-soft); }

.category-picker input { min-width: 0; }
.floating-options { position: fixed; z-index: 40; inset: auto; margin: 0; }

@media (max-width: 760px) {
  .category-picker input { font-size: 16px; }
}
</style>
