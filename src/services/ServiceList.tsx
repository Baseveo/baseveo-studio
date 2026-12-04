import type { PlatformService } from './platformServices';

interface ServiceListProps {
  readonly services: readonly PlatformService[];
}

/** Navigation list of the project's services. */
export function ServiceList({ services }: ServiceListProps) {
  return (
    <nav aria-label="Services">
      <ul>
        {services.map((service) => (
          <li key={service.name}>{service.label}</li>
        ))}
      </ul>
    </nav>
  );
}
