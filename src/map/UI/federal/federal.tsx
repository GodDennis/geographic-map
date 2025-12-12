import { memo, useCallback } from 'react'

type Props = Omit<React.SVGProps<SVGGElement>, 'onClick'> & {
  foId: number | string
  foName: string
  isClickable: boolean
  onClick: (foId: number | string, foName: string) => void
}

export const Federal = memo(
  ({ foId, foName, onClick, isClickable, ...rest }: Props) => {
    const handleFoClick = useCallback(() => {
      if (isClickable) {
        return
      }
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
  },
)
