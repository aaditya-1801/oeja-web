/** Approved records predating per-service approvals retain access to the core hospital visit. */
export function effectiveApprovedServices(helper) {
  const services = helper.approvedServices ?? [];
  return services.length || helper.approvedServicesExplicit ? services : ['hospital_visit'];
}

export function canServeRekhaService(helper, service = 'hospital_visit') {
  return !!helper && effectiveApprovedServices(helper).includes(service);
}
