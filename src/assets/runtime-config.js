// Set public URLs for the deployment. An empty API base uses the frontend origin.
const localAngular = window.location.hostname === 'localhost' && window.location.port === '4200';
const apiBaseUrl = localAngular
  ? '/'
  : 'https://1fvzusb0vd.execute-api.us-east-1.amazonaws.com/production';

window.ZEP_CONFIG = {
  apiBaseUrl,
  graphqlEndpoint: 'graphql',
  supportEmail: '',
  primeUiLicense: '',
  ...window.ZEP_CONFIG

};
