# Public test-only TLS material

The localhost certificate and private key in this folder are intentionally public, generated only for automated HTTPS tests, and never suitable for deployment. They contain no production identity. Tests explicitly trust this certificate through a child process's `NODE_EXTRA_CA_CERTS`; certificate verification stays enabled.
