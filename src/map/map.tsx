/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from 'react'
import styles from './styles.module.scss'
import * as d3 from 'd3'

import * as topojson from 'topojson-client'
import classNames from 'classnames'
import { RegionPath } from './UI/region/region'
import { Federal } from './UI/federal/federal'

export interface PathData {
  d: string
  id: number | string
  name: string
}

interface DistrictData {
  fo_id: number
  fo_name: string
  regions: PathData[]
}

type mapAreaAtributes = {
  id?: string | number
  name?: string | null
}

const width = 1000
const height = 700
const animationDuration = 700

export default function Map() {
  // Преобразованные данные из topojson в массив DistrictData для дальнейшей работы
  const [districts, setDistricts] = useState<DistrictData[] | null>(null)

  // состояние для зума карты, так же используется для уменьшения/увеличения stroke-width при зуме
  const [transform, setTransform] = useState({ x: 0, y: 0, k: 1 })

  // состояние для выбранного ФО
  const [selectedFo, setSelectedFo] = useState<mapAreaAtributes | null>(null)
  // состояние для выбранного региона
  const [selectedRegion, setSelectedRegion] = useState<mapAreaAtributes | null>(
    null,
  )

  const projection = d3 // https://d3js.org/d3-geo/projection
    .geoAlbers() // используется коническая проекция для минимального искажения
    .rotate([-100, 0]) // выравнивает карту по оси X
    .center([-10, 65]) // устанавливает географический центр
    .parallels([52, 64]) // устанавливает параллели для минимального искажения конической проекции
    .scale(700) // устанавливает масштаб карты
    .translate([width / 2, height / 2]) // устанавливает центр карты в середину SVG (для корректного рендера)

  // Генератор path для рендера карты
  const pathGenerator = d3.geoPath().projection(projection)

  // dataDTO для создания древовидной структуры из topojson в массив DistrictData для удобства работы
  const processTopologyData = (
    topology: any,
    pathGenerator: d3.GeoPath<any, d3.GeoPermissibleObjects>,
  ): DistrictData[] => {
    return topology.federalDistricts.map((district: any) => ({
      fo_id: district.fo_id,
      fo_name: district.fo_name,
      regions:
        district.regions
          .map((region: any) => {
            const geoFeature = topojson.feature(topology, {
              type: 'GeometryCollection',
              geometries: [region],
            }) as any

            const feature = geoFeature?.features?.[0] || null
            if (!feature) return null

            // Объединяем свойства региона с информацией об округе
            feature.properties = {
              ...feature.properties,
              ...region.properties,
              districtId: district.fo_id,
              districtName: district.fo_name,
            }

            return {
              d: pathGenerator(feature) || '',
              id: feature.properties?.id || '',
              name:
                feature.properties?.name || feature.properties?.NL_NAME_1 || '',
            }
          })
          .filter(
            (pathData: PathData | null): pathData is PathData =>
              pathData !== null,
          ) ?? [],
    }))
  }

  // Загрузка топологии из topojson
  useEffect(() => {
    const fetchTopology = async () => {
      const response = await fetch('/src/data/geo3.topojson')
      const topology = await response.json()
      setDistricts(processTopologyData(topology, pathGenerator))
    }
    fetchTopology()
  }, [])

  const svgRef = useRef<SVGSVGElement>(null) // ref на SVG элемент

  // сохраняет инстанс D3 zoom между рендерами, чтобы не пересоздавать его при каждом рендере
  const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null)

  // Инициализация zoom behavior
  useEffect(() => {
    if (!svgRef.current) return

    const svg = d3.select(svgRef.current)

    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.5, 10])
      .on('zoom', (event) => {
        const { x, y, k } = event.transform
        setTransform({ x, y, k })
      })

    zoomRef.current = zoom
    svg.call(zoom)

    return () => {
      svg.on('.zoom', null)
    }
  }, [])

  // Сброс зума карты
  const resetZoom = useCallback(() => {
    if (!svgRef.current || !zoomRef.current) return

    const svg = d3.select(svgRef.current)

    svg
      .transition() // анимация смены трансформации
      .duration(animationDuration) // длительность анимации
      .ease(d3.easeCubicInOut) // функция анимации
      .call(zoomRef.current.transform, d3.zoomIdentity) // изначальное состояние d3.zoomIdentity - это масштаб 1, смещение 0,0
  }, [])

  // Зум к элементу по его bounding box
  const zoomToElement = useCallback(
    (element: SVGGraphicsElement, padding = 0.1) => {
      if (!svgRef.current || !zoomRef.current) return

      const svg = d3.select(svgRef.current)
      const bbox = element.getBBox()

      // Добавляем padding
      const paddingX = bbox.width * padding
      const paddingY = bbox.height * padding

      const x0 = bbox.x - paddingX
      const y0 = bbox.y - paddingY
      const x1 = bbox.x + bbox.width + paddingX
      const y1 = bbox.y + bbox.height + paddingY

      // Вычисляем масштаб и смещение
      const scale = Math.min(
        width / (x1 - x0),
        height / (y1 - y0),
        6, // максимальный зум
      )

      const translateX = width / 2 - (scale * (x0 + x1)) / 2
      const translateY = height / 2 - (scale * (y0 + y1)) / 2

      const newTransform = d3.zoomIdentity
        .translate(translateX, translateY) // устанавливает смещение для d3.zoomIdentity
        .scale(scale) // устанавливает масштаб для d3.zoomIdentity

      svg
        .transition() // анимация смены трансформации
        .duration(animationDuration) // длительность анимации
        .ease(d3.easeCubicInOut) // функция анимации
        .call(zoomRef.current.transform, newTransform) // устанавливает трансформацию для d3.zoomIdentity
    },
    [],
  )

  // Зум к FO
  const zoomToFo = useCallback(
    (foId: string | number) => {
      if (!svgRef.current) return

      // Находим элемент ФО по его data-fo-id
      const foElement = svgRef.current.querySelector(
        `[data-fo-id="${foId}"]`,
      ) as SVGGraphicsElement | null

      if (foElement) {
        zoomToElement(foElement, 0.15)
      }
    },
    [zoomToElement],
  )

  // Зум к региону
  const zoomToRegion = useCallback(
    (regionId: string | number) => {
      if (!svgRef.current) return

      // Находим элемент региона по его data-region-id
      const regionElement = svgRef.current.querySelector(
        `[data-region-id="${regionId}"]`,
      ) as SVGGraphicsElement | null

      if (regionElement) {
        zoomToElement(regionElement, 0.3)
      }
    },
    [zoomToElement],
  )

  const reset = useCallback(
    (e: MouseEvent<SVGSVGElement>) => {
      if (e.target === e.currentTarget) {
        setSelectedFo(null)
        setSelectedRegion(null)
        resetZoom()
      }
    },
    [resetZoom],
  )

  const onRegionClick = useCallback(
    (regionId: string | number, regionName: string | null) => {
      setSelectedRegion({ id: regionId, name: regionName })
      zoomToRegion(regionId)
    },
    [zoomToRegion],
  )

  const onFoClick = useCallback(
    (foId: string | number, foName: string | null) => {
      setSelectedFo({ id: foId, name: foName })
      setSelectedRegion(null)
      zoomToFo(foId)
    },
    [zoomToFo],
  )

  // Рендер ФО основная часть карты
  const federalRender = () =>
    districts?.map((district) => {
      const isThisFoSelected = selectedFo?.id === district.fo_id
      // hover на ФО работает всегда, кроме выбранного ФО
      const canHoverFo = !isThisFoSelected
      const canHoverRegions = isThisFoSelected // hover на регионы только в выбранном ФО

      return (
        <Federal
          transform={`translate(${transform.x}, ${transform.y}) scale(${transform.k})`}
          key={district.fo_id + 'fo'}
          foId={district.fo_id}
          foName={district.fo_name}
          className={classNames(styles.fo, {
            [styles.foHoverable]: canHoverFo,
            [styles.selectedFo]: isThisFoSelected,
          })}
          onClick={onFoClick}
          isClickable={isThisFoSelected}>
          {district.regions.map((region, index) => (
            <RegionPath
              key={region.id + 'region' + index}
              onClick={onRegionClick}
              regionId={region.id}
              regionName={region.name}
              isClickable={canHoverRegions}
              className={classNames(styles.region, {
                [styles.regionHoverable]: canHoverRegions,
                [styles.disabledRegion]: !canHoverRegions,
                [styles.selectedRegion]: selectedRegion?.id === region.id,
              })}
              d={region.d}
            />
          ))}
        </Federal>
      )
    }) ?? []

  // Вычисляем overlay paths для выделения поверх всего
  const overlayPaths = useMemo(() => {
    if (!districts) return { foPaths: [], regionPath: null }

    // Paths выбранного ФО
    const selectedDistrict = districts.find((d) => d.fo_id === selectedFo?.id)
    const foPaths = selectedDistrict?.regions.map((r) => r.d) ?? []

    // Path выбранного региона
    const regionPath =
      selectedDistrict?.regions.find((r) => r.id === selectedRegion?.id)?.d ??
      null

    return { foPaths, regionPath }
  }, [districts, selectedFo?.id, selectedRegion?.id])

  // Необходим для выделения выбранного ФО и региона, так как если вешать stroke или filter на основные path, то они будут перекрываться из-за особеностей рендера svg
  const overlayRender = () => (
    <g
      className={styles.overlayLayer}
      transform={`translate(${transform.x}, ${transform.y}) scale(${transform.k})`}
      pointerEvents="none">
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

  return (
    <>
      <div className={styles.mapHeader}>
        <div>Федеральный округ: {selectedFo?.name}</div>
        <div>Регион: {selectedRegion?.name}</div>
      </div>
      <div className={styles.mapContainer}>
        <svg
          ref={svgRef}
          onClick={reset}
          className={styles.map}
          viewBox={`0 0 ${width} ${height}`}
          style={
            {
              // CSS переменные для адаптивной ширины обводки при зуме
              '--stroke-width': `${1 / transform.k}px`,
              '--stroke-width-hover': `${2 / transform.k}px`,
              '--stroke-width-selected': `${2 / transform.k}px`,
            } as React.CSSProperties
          }>
          {federalRender()}
          {/* === OVERLAY СЛОЙ — поверх всех элементов === */}
          {overlayRender()}
        </svg>
      </div>
    </>
  )
}
