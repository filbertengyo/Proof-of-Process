#!/bin/sh
# Dev settings for the compose `ipfs` service. Kubo's image runs this on every start, before the daemon, so editing it
# and restarting the service is enough.
set -eu

# The Canvas uploads from the browser, so the API must accept its origin. The API is an admin interface (it can unpin,
# change config, shut the node down): compose publishes it on 127.0.0.1 only, and these are the only origins allowed.
ipfs config --json API.HTTPHeaders.Access-Control-Allow-Origin '["http://localhost:8080", "http://127.0.0.1:8080"]'
ipfs config --json API.HTTPHeaders.Access-Control-Allow-Methods '["GET", "POST"]'

# Serve only what this node holds; never fetch from other peers through the gateway.
ipfs config --json Gateway.NoFetch true
