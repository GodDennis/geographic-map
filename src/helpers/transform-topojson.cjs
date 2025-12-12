#!/usr/bin/env node
/**
 * Скрипт для преобразования test.topojson в древовидную структуру
 * Создает структуру по федеральным округам на основе map-data-full.ts
 *
 * Запуск:
 *   Из корня проекта (использует geo3.topojson по умолчанию):
 *     node src/transform-topojson.cjs
 *
 *   С указанием входного файла:
 *     node src/transform-topojson.cjs geo3.topojson
 *
 *   С указанием входного и выходного файла:
 *     node src/transform-topojson.cjs geo3.topojson geo3-transformed.topojson
 *
 *   Из любого места (абсолютный путь):
 *     node C:\Users\User\Desktop\web\d3tesst\src\transform-topojson.cjs
 *
 *   Или через npm скрипт:
 *     npm run transform-topojson
 *
 * Требования:
 *   - Установлен tsx: npm install --save-dev tsx
 *   - Файл geo3.topojson (или другой указанный) должен существовать в директории src/
 */

const fs = require('fs')
const path = require('path')
const { createRequire } = require('module')

// В CommonJS __dirname доступен напрямую
// Получаем путь к директории скрипта
const scriptDir = __dirname

// Импортируем данные из TypeScript файла через tsx
let MAP_DATA
try {
  const { execSync } = require('child_process')

  // Создаем временный TS файл для импорта через tsx
  const tempScript = path.join(scriptDir, '.temp-import.ts')
  // Используем относительный путь для импорта
  const importCode = `import { MAP_DATA } from '../data/map-data-full.ts';\nconsole.log(JSON.stringify(MAP_DATA));\n`
  fs.writeFileSync(tempScript, importCode)

  try {
    // Запускаем через tsx с правильным путем
    const tempScriptRelative = path.relative(scriptDir, tempScript)
    const result = execSync(`npx tsx "${tempScriptRelative}"`, {
      cwd: scriptDir,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: true,
    })
    const output = result.trim()
    MAP_DATA = JSON.parse(output)
    // Удаляем временный файл
    fs.unlinkSync(tempScript)
  } catch (tsxError) {
    // Удаляем временный файл даже при ошибке
    if (fs.existsSync(tempScript)) {
      try {
        fs.unlinkSync(tempScript)
      } catch (e) {}
    }
    throw tsxError
  }
} catch (error) {
  console.error('Ошибка импорта через tsx:', error.message)
  console.error('Убедитесь, что tsx установлен: npm install --save-dev tsx')
  process.exit(1)
}

let counter = 0
let counter2 = 0
const setData = new Set()
const setTopojson = new Set()

// Функции для сравнения Set
function setDifference(set1, set2) {
  // Возвращает элементы, которые есть в set1, но нет в set2
  const diff = new Set()
  for (const item of set1) {
    if (!set2.has(item)) {
      diff.add(item)
    }
  }
  return diff
}

function setIntersection(set1, set2) {
  // Возвращает элементы, которые есть в обоих Set
  const intersection = new Set()
  for (const item of set1) {
    if (set2.has(item)) {
      intersection.add(item)
    }
  }
  return intersection
}

function transformTopology(topology) {
  const FOs = []

  // Получаем все геометрии из существующего объекта geo3
  const existingGeometries = topology.objects.data.geometries

  MAP_DATA.forEach((fo) => {
    fo.regions.forEach((region) => {
      setTopojson.add(region.name)
      existingGeometries.forEach((geometry) => {
        if (geometry.properties.NL_NAME_1 === region.name) {
          setData.add(geometry.properties.NL_NAME_1)
        }
      })
    })
  })

  // Создаем Set всех регионов из TopoJSON
  const allTopojsonRegions = new Set()
  existingGeometries.forEach((geometry) => {
    if (geometry.properties.NL_NAME_1) {
      allTopojsonRegions.add(geometry.properties.NL_NAME_1)
    }
  })

  // Анализ отсутствующих названий
  console.log('\n=== Анализ отсутствующих названий ===')
  console.log(`Всего регионов в MAP_DATA: ${setTopojson.size}`)
  console.log(`Найдено совпадений в TopoJSON: ${setData.size}`)
  console.log(`Всего регионов в TopoJSON: ${allTopojsonRegions.size}`)

  // Что есть в MAP_DATA, но не найдено в TopoJSON
  const missingInTopojson = setDifference(setTopojson, setData)
  if (missingInTopojson.size > 0) {
    console.log(
      `\n❌ Отсутствует в TopoJSON (${missingInTopojson.size} регионов):`,
    )
    Array.from(missingInTopojson)
      .sort()
      .forEach((name, i) => {
        console.log(`  ${i + 1}. ${name}`)
      })
  } else {
    console.log('\n✅ Все регионы из MAP_DATA найдены в TopoJSON')
  }

  // Что есть в TopoJSON, но нет в MAP_DATA
  const missingInMapData = setDifference(allTopojsonRegions, setTopojson)
  if (missingInMapData.size > 0) {
    console.log(
      `\n⚠️  Есть в TopoJSON, но нет в MAP_DATA (${missingInMapData.size} регионов):`,
    )
    Array.from(missingInMapData)
      .sort()
      .forEach((name, i) => {
        console.log(`  ${i + 1}. ${name}`)
      })
  }

  // Общие элементы
  const common = setIntersection(setTopojson, allTopojsonRegions)
  console.log(`\n✅ Общих регионов: ${common.size}`)
  console.log('=====================================\n')

  // Создаем объект для каждого федерального округа
  MAP_DATA.forEach((fo) => {
    const regions = fo.regions
      .map((region) => {
        // Ищем соответствующую геометрию в TopoJSON
        const topoRegion = existingGeometries.find(
          (topoRegion) => topoRegion.properties.NL_NAME_1 === region.name,
        )

        // Если регион найден, создаем объединенную структуру
        if (topoRegion) {
          return {
            // Данные из TopoJSON геометрии
            arcs: topoRegion.arcs,
            type: topoRegion.type,
            // Данные из MAP_DATA с дополнительными свойствами
            properties: {
              id: region.id,
              name: region.name,
              fill: region.fill,
              fillOpacity: region.fillOpacity,
              fillRule: region.fillRule,
              clipRule: region.clipRule,
              coordinateCoefficient: region.coordinateCoefficient,
              districtId: fo.id,
              districtName: fo.name,
              // Сохраняем оригинальное название из TopoJSON для отладки
              originalName: topoRegion.properties.NL_NAME_1,
            },
          }
        }
        // Если регион не найден, возвращаем null (будет отфильтрован)
        return null
      })
      .filter((region) => region !== null) // Убираем не найденные регионы

    FOs.push({
      fo_id: fo.id,
      fo_name: fo.name,
      regions: regions,
      regionsCount: regions.length,
      totalRegionsInData: fo.regions.length,
    })
  })

  console.log('\n=== Структура федеральных округов ===')
  FOs.forEach((fo) => {
    console.log(`\n${fo.fo_name} (ID: ${fo.fo_id}):`)
    console.log(
      `  Найдено регионов: ${fo.regionsCount} из ${fo.totalRegionsInData}`,
    )
    if (fo.regionsCount < fo.totalRegionsInData) {
      const missing = fo.totalRegionsInData - fo.regionsCount
      console.log(`  ⚠️  Отсутствует: ${missing} регионов`)
    }
  })
  console.log('\n=====================================\n')

  return FOs
}
console.log(counter)
// Определяем путь к файлу относительно директории скрипта
// Можно указать имя файла через аргумент командной строки или использовать geo3.topojson по умолчанию
const inputFile = process.argv[2] || '../data/data.topojson'
const topojsonPath = path.join(scriptDir, inputFile)

// Проверяем существование файла
if (!fs.existsSync(topojsonPath)) {
  console.error(`Ошибка: файл ${topojsonPath} не найден`)
  process.exit(1)
}

console.log('Чтение файла...')
const topology = JSON.parse(fs.readFileSync(topojsonPath, 'utf8'))

console.log('Преобразование структуры...')
// Создаем новую структуру
const FOs = transformTopology(topology)

// Сохраняем массив федеральных округов
topology.federalDistricts = FOs
delete topology.objects

console.log(topology)

// Сохраняем обновленный файл (можно указать выходной файл через аргумент)
const outputFile =
  process.argv[3] || inputFile.replace('.topojson', '-final.topojson')
const outputPath = path.join(scriptDir, outputFile)
fs.writeFileSync(outputPath, JSON.stringify(topology, null, null))
