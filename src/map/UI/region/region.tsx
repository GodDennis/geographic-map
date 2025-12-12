import { memo, useCallback, type SVGProps } from 'react'

type Props = Omit<SVGProps<SVGPathElement>, 'onClick'> & {
  regionId: string | number
  regionName: string | null
  onClick: (regionId: string | number, regionName: string | null) => void
  isClickable: boolean
}

export const RegionPath = memo((props: Props) => {
  const { regionId, regionName, onClick, isClickable, ...rest } = props
  const handleRegionClick = useCallback(() => {
    if (!isClickable) {
      return
    }
    onClick(regionId, regionName)
  }, [isClickable, onClick, regionId, regionName])

  return (
    <path data-region-id={regionId} onClick={handleRegionClick} {...rest} />
  )
})
