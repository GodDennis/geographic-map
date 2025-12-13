# Интерактивная карта России на React + D3.js

## 📋 Оглавление

1. [Обзор проекта](#обзор-проекта)
2. [Стек технологий](#стек-технологий)
3. [Структура данных](#структура-данных)
4. [Картографическая проекция](#картографическая-проекция)
5. [Обработка TopoJSON](#обработка-topojson)
6. [Система зума](#система-зума)
7. [Взаимодействие с картой](#взаимодействие-с-картой)
8. [Overlay система для выделения](#overlay-система-для-выделения)
9. [Оптимизация рендеринга](#оптимизация-рендеринга)
10. [CSS переменные для адаптивных стилей](#css-переменные-для-адаптивных-стилей)

---

## Обзор проекта

Интерактивная карта России с иерархической навигацией:

- **Уровень 1:** Федеральные округа (ФО)
- **Уровень 2:** Регионы внутри ФО

**Функциональность:**

- Плавный зум и панорамирование
- Анимированный переход при выборе ФО/региона
- Адаптивная ширина обводок при зуме
- Hover-эффекты на каждом уровне

---

## Стек технологий

| Технология         | Назначение                               |
| ------------------ | ---------------------------------------- |
| React 19           | UI фреймворк                             |
| TypeScript         | Типизация                                |
| D3.js              | Картографические проекции, zoom behavior |
| TopoJSON           | Формат географических данных             |
| CSS Modules + SCSS | Стилизация                               |

---

## Структура данных

### Типы данных

```typescript
// Данные одного региона
interface PathData {
  d: string // SVG path (d attribute)
  id: number | string // Уникальный ID региона
  name: string // Название региона
}

// Данные федерального округа
interface DistrictData {
  fo_id: number // ID федерального округа
  fo_name: string // Название ФО
  regions: PathData[] // Массив регионов
}

// Атрибуты выбранной области
type mapAreaAtributes = {
  id?: string | number
  name?: string | null
}
```

### Иерархия данных

```
districts: DistrictData[]
├── ФО "Центральный"
│   ├── region: "Москва"
│   ├── region: "Московская область"
│   └── ...
├── ФО "Северо-Западный"
│   ├── region: "Санкт-Петербург"
│   └── ...
└── ...
```

---

## Картографическая проекция

### Настройка проекции Альберса

```typescript
const projection = d3
  .geoAlbers() // Коническая равновеликая проекция
  .rotate([-100, 0]) // Поворот глобуса (центрирование России)
  .center([-10, 65]) // Географический центр карты [долгота, широта]
  .parallels([52, 64]) // Стандартные параллели (минимум искажений)
  .scale(700) // Масштаб проекции
  .translate([width / 2, height / 2]) // Центр SVG в пикселях
```

### Что делает каждый параметр:

| Метод                   | Описание                                                  |
| ----------------------- | --------------------------------------------------------- |
| `geoAlbers()`           | Коническая проекция — минимум искажений для средних широт |
| `rotate([-100, 0])`     | Поворачивает глобус, чтобы Россия была в центре           |
| `center([-10, 65])`     | Географическая точка в центре карты                       |
| `parallels([52, 64])`   | Широты с минимальными искажениями (52°-64° — Россия)      |
| `scale(700)`            | Масштаб отображения                                       |
| `translate([500, 350])` | Куда поместить центр в SVG (пиксели)                      |

### Генератор путей

```typescript
const pathGenerator = d3.geoPath().projection(projection)

// Использование:
const svgPath = pathGenerator(geoFeature) // → "M 100 200 L 150 250 ..."
```

---

## Обработка TopoJSON

### Загрузка данных

```typescript
useEffect(() => {
  const fetchTopology = async () => {
    const response = await fetch('/src/data/geo3.topojson')
    const topology = await response.json()
    setDistricts(processTopologyData(topology, pathGenerator))
  }
  fetchTopology()
}, [])
```

### Преобразование TopoJSON → DistrictData

```typescript
const processTopologyData = (
  topology: any,
  pathGenerator: d3.GeoPath<any, d3.GeoPermissibleObjects>,
): DistrictData[] => {
  return topology.federalDistricts.map((district: any) => ({
    fo_id: district.fo_id,
    fo_name: district.fo_name,
    regions: district.regions
      .map((region: any) => {
        // Конвертируем TopoJSON geometry → GeoJSON feature
        const geoFeature = topojson.feature(topology, {
          type: 'GeometryCollection',
          geometries: [region],
        }) as any

        const feature = geoFeature?.features?.[0] || null
        if (!feature) return null

        return {
          d: pathGenerator(feature) || '', // SVG path
          id: feature.properties?.id || '',
          name: feature.properties?.name || '',
        }
      })
      .filter((p): p is PathData => p !== null),
  }))
}
```

---

## Система зума

### Инициализация D3 Zoom

```typescript
const svgRef = useRef<SVGSVGElement>(null)
const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null)
const [transform, setTransform] = useState({ x: 0, y: 0, k: 1 })

useEffect(() => {
  if (!svgRef.current) return

  const svg = d3.select(svgRef.current)

  const zoom = d3
    .zoom<SVGSVGElement, unknown>()
    .scaleExtent([0.5, 10]) // Диапазон зума: 0.5x — 10x
    .on('zoom', (event) => {
      const { x, y, k } = event.transform
      setTransform({ x, y, k }) // Синхронизация с React state
    })

  zoomRef.current = zoom // Сохраняем для программного управления
  svg.call(zoom) // Привязываем к SVG

  return () => {
    svg.on('.zoom', null) // Cleanup
  }
}, [])
```

### Сброс зума

```typescript
const resetZoom = useCallback(() => {
  if (!svgRef.current || !zoomRef.current) return

  const svg = d3.select(svgRef.current)

  svg
    .transition()
    .duration(700) // Анимация 700мс
    .ease(d3.easeCubicInOut) // Плавное ускорение/замедление
    .call(zoomRef.current.transform, d3.zoomIdentity) // {x: 0, y: 0, k: 1}
}, [])
```

### Зум к элементу

```typescript
const zoomToElement = useCallback(
  (element: SVGGraphicsElement, padding = 0.1) => {
    if (!svgRef.current || !zoomRef.current) return

    const svg = d3.select(svgRef.current)
    const bbox = element.getBBox() // Bounding box элемента

    // Добавляем отступы
    const paddingX = bbox.width * padding
    const paddingY = bbox.height * padding

    const x0 = bbox.x - paddingX
    const y0 = bbox.y - paddingY
    const x1 = bbox.x + bbox.width + paddingX
    const y1 = bbox.y + bbox.height + paddingY

    // Вычисляем масштаб
    const scale = Math.min(
      width / (x1 - x0),
      height / (y1 - y0),
      6, // Максимальный зум
    )

    // Вычисляем смещение для центрирования
    const translateX = width / 2 - (scale * (x0 + x1)) / 2
    const translateY = height / 2 - (scale * (y0 + y1)) / 2

    const newTransform = d3.zoomIdentity
      .translate(translateX, translateY)
      .scale(scale)

    svg
      .transition()
      .duration(700)
      .ease(d3.easeCubicInOut)
      .call(zoomRef.current.transform, newTransform)
  },
  [],
)
```

### Зум к ФО и региону

```typescript
const zoomToFo = useCallback(
  (foId: string | number) => {
    const foElement = svgRef.current?.querySelector(
      `[data-fo-id="${foId}"]`,
    ) as SVGGraphicsElement | null

    if (foElement) zoomToElement(foElement, 0.15)
  },
  [zoomToElement],
)

const zoomToRegion = useCallback(
  (regionId: string | number) => {
    const regionElement = svgRef.current?.querySelector(
      `[data-region-id="${regionId}"]`,
    ) as SVGGraphicsElement | null

    if (regionElement) zoomToElement(regionElement, 0.3)
  },
  [zoomToElement],
)
```

---

## Взаимодействие с картой

### Обработчики кликов

```typescript
const reset = useCallback(
  (e: MouseEvent<SVGSVGElement>) => {
    // Сброс только при клике на пустую область SVG
    if (e.target === e.currentTarget) {
      setSelectedFo(null)
      setSelectedRegion(null)
      resetZoom()
    }
  },
  [resetZoom],
)

const onFoClick = useCallback(
  (foId: string | number, foName: string | null) => {
    setSelectedFo({ id: foId, name: foName })
    setSelectedRegion(null) // Сбрасываем выбор региона
    zoomToFo(foId)
  },
  [zoomToFo],
)

const onRegionClick = useCallback(
  (regionId: string | number, regionName: string | null) => {
    setSelectedRegion({ id: regionId, name: regionName })
    zoomToRegion(regionId)
  },
  [zoomToRegion],
)
```

### Логика hover-состояний

```typescript
const federalRender = () =>
  districts?.map((district) => {
    const isThisFoSelected = selectedFo?.id === district.fo_id

    // Hover на ФО работает для всех НЕвыбранных ФО
    const canHoverFo = !isThisFoSelected

    // Hover на регионы только внутри выбранного ФО
    const canHoverRegions = isThisFoSelected

    return (
      <Federal
        className={classNames(styles.fo, {
          [styles.foHoverable]: canHoverFo,
          [styles.selectedFo]: isThisFoSelected,
        })}
        // ...
      >
        {district.regions.map((region) => (
          <RegionPath
            className={classNames(styles.region, {
              [styles.regionHoverable]: canHoverRegions,
              [styles.disabledRegion]: !canHoverRegions,
              [styles.selectedRegion]: selectedRegion?.id === region.id,
            })}
            // ...
          />
        ))}
      </Federal>
    )
  })
```

---

## Overlay система для выделения

### Проблема

SVG рендерит элементы в порядке DOM — stroke одного элемента перекрывает stroke соседнего.

### Решение

Отдельный слой для обводок поверх всех элементов.

```typescript
const overlayPaths = useMemo(() => {
  if (!districts) return { foPaths: [], regionPath: null }

  const selectedDistrict = districts.find((d) => d.fo_id === selectedFo?.id)

  // Все paths выбранного ФО
  const foPaths = selectedDistrict?.regions.map((r) => r.d) ?? []

  // Path выбранного региона
  const regionPath =
    selectedDistrict?.regions.find((r) => r.id === selectedRegion?.id)?.d ??
    null

  return { foPaths, regionPath }
}, [districts, selectedFo?.id, selectedRegion?.id])
```

### Рендер overlay слоя

```typescript
const overlayRender = () => (
  <g
    className={styles.overlayLayer}
    transform={`translate(${transform.x}, ${transform.y}) scale(${transform.k})`}
    pointerEvents="none">  {/* Не перехватывает клики */}

    {/* Обводка выбранного ФО */}
    {overlayPaths.foPaths.map((d, i) => (
      <path key={`fo-overlay-${i}`} d={d} className={styles.foOverlay} />
    ))}

    {/* Обводка выбранного региона */}
    {overlayPaths.regionPath && (
      <path d={overlayPaths.regionPath} className={styles.regionOverlay} />
    )}
  </g>
)
```

### Стили overlay

```scss
.overlayLayer {
  pointer-events: none;
}

.foOverlay {
  fill: none;
  stroke: #3b82f6; // Синяя обводка ФО
  stroke-width: var(--stroke-width-selected);
  stroke-linejoin: round;
}

.regionOverlay {
  fill: none;
  stroke: #dc2626; // Красная обводка региона
  stroke-width: calc(var(--stroke-width-selected) * 1.5); // Толще
  stroke-linejoin: round;
}
```

---

## Оптимизация рендеринга

### Мемоизация компонентов

```typescript
// Federal.tsx
export const Federal = memo(
  ({ foId, foName, onClick, isClickable, ...rest }: Props) => {
    const handleFoClick = useCallback(() => {
      if (isClickable) return
      onClick(foId, foName)
    }, [isClickable, onClick, foId, foName])

    return (
      <g
        data-fo-id={foId}
        data-fo-name={foName}
        onClick={handleFoClick}
        {...rest}
      />
    )
  }
)
```

```typescript
// RegionPath.tsx
export const RegionPath = memo((props: Props) => {
  const { regionId, regionName, onClick, isClickable, ...rest } = props

  const handleRegionClick = useCallback(() => {
    if (!isClickable) return
    onClick(regionId, regionName)
  }, [isClickable, onClick, regionId, regionName])

  return (
    <path
      data-region-id={regionId}
      onClick={handleRegionClick}
      {...rest}
    />
  )
})
```

### Data-атрибуты для поиска элементов

```tsx
<g data-fo-id={foId}>           // Для querySelector('[data-fo-id="..."]')
<path data-region-id={regionId}> // Для querySelector('[data-region-id="..."]')
```

---

## CSS переменные для адаптивных стилей

### Динамическое изменение при зуме

```tsx
<svg
  style={{
    '--stroke-width': `${1 / transform.k}px`,
    '--stroke-width-hover': `${2 / transform.k}px`,
    '--stroke-width-selected': `${2 / transform.k}px`,
  } as React.CSSProperties}
>
```

### Использование в SCSS

```scss
.map {
  // Дефолтные значения
  --stroke-width: 0.5px;
  --stroke-width-hover: 2px;
  --stroke-width-selected: 2px;
}

.region {
  stroke-width: var(--stroke-width); // Адаптируется к зуму
}

.regionHoverable:hover {
  stroke-width: var(--stroke-width-hover); // Толще при наведении
}
```

### Как это работает

| Зум (k)   | --stroke-width | Визуально                     |
| --------- | -------------- | ----------------------------- |
| 1 (100%)  | 1px            | Обычная толщина               |
| 2 (200%)  | 0.5px          | Тоньше, но визуально такая же |
| 4 (400%)  | 0.25px         | Ещё тоньше                    |
| 0.5 (50%) | 2px            | Толще                         |

---

## Структура компонентов

```
<Map>
  ├── <svg>
  │   ├── <Federal> (g)           ← ФО #1
  │   │   ├── <RegionPath> (path) ← Регион
  │   │   ├── <RegionPath> (path) ← Регион
  │   │   └── ...
  │   ├── <Federal> (g)           ← ФО #2
  │   │   └── ...
  │   ├── ...
  │   └── <g class="overlayLayer"> ← Overlay (поверх всего)
  │       ├── <path> (foOverlay)
  │       └── <path> (regionOverlay)
  └── </svg>
```

---

## Итоги

### Ключевые решения:

1. **D3 + React интеграция** через `useRef` для zoom behavior
2. **TopoJSON** для компактного хранения географии
3. **Overlay слой** для корректного отображения выделений
4. **CSS переменные** для адаптивной толщины линий
5. **Мемоизация** компонентов для производительности
6. **Data-атрибуты** для поиска DOM элементов

### Потенциальные улучшения:

- [ ] Ленивая загрузка регионов при зуме
- [ ] WebGL рендеринг для больших данных
- [ ] Кэширование SVG paths
- [ ] Server-side rendering
