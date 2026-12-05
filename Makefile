.PHONY: verify test build eval dev-chat-db dev-chat dev-agent

PYTHON := assignment-2-policy-agent/.venv/bin/python

verify: test build eval

test:
	npm --prefix assignment-1-fullstack-chat run typecheck
	npm --prefix assignment-1-fullstack-chat test
	cd assignment-2-policy-agent && $(abspath $(PYTHON)) -m pytest -q

build:
	npm --prefix assignment-1-fullstack-chat run build

eval:
	cd assignment-2-policy-agent && $(abspath $(PYTHON)) -m policy_agent eval --fail-under 1.0

dev-chat-db:
	npm --prefix assignment-1-fullstack-chat run dev:db

dev-chat:
	npm --prefix assignment-1-fullstack-chat run dev

dev-agent:
	cd assignment-2-policy-agent && $(abspath $(PYTHON)) -m policy_agent serve
