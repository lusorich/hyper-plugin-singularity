export default {
    type: 'string',
    env: 'SINGULARITY_TIMEZONE',
    default: '',
    title: 'Singularity timezone',
    description: 'IANA timezone (for example Europe/Belgrade) used to compute today, overdue and day boundaries for Singularity data. Empty means the timezone of the machine running Hyper.',
};
