import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../../../components/ui/Navigation'
import { PermissionMatrix } from './components/PermissionMatrix'

export function PermissionsReferencePage() {
  const { t } = useTranslation()
  return (
    <div className="stack">
      <PageHeader
        title={t('admin.permissions.title')}
        description={t('admin.permissions.pageDescription')}
      >
        <Link className="btn outline" to="/admin/officers">
          {t('admin.officers.backToList')}
        </Link>
      </PageHeader>
      <PermissionMatrix />
    </div>
  )
}
