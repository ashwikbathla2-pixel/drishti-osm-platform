"""Small async, Motor-shaped in-memory database for local/offline Drishti runs.

It intentionally implements only the Mongo operations used by this application.
Production deployments still use Motor whenever MONGO_URL is configured.
"""
from __future__ import annotations

import copy
from dataclasses import dataclass
from typing import Any, Dict, Iterable, List, Optional


_MISSING = object()


def _get(document: Dict[str, Any], path: str, default: Any = None) -> Any:
    value: Any = document
    for part in path.split("."):
        if not isinstance(value, dict) or part not in value:
            return default
        value = value[part]
    return value


def _set(document: Dict[str, Any], path: str, value: Any) -> None:
    current = document
    parts = path.split(".")
    for part in parts[:-1]:
        child = current.get(part)
        if not isinstance(child, dict):
            child = {}
            current[part] = child
        current = child
    current[parts[-1]] = copy.deepcopy(value)


def _delete(document: Dict[str, Any], path: str) -> None:
    current = document
    parts = path.split(".")
    for part in parts[:-1]:
        if not isinstance(current, dict) or part not in current:
            return
        current = current[part]
    if isinstance(current, dict):
        current.pop(parts[-1], None)


def _matches(document: Dict[str, Any], query: Optional[Dict[str, Any]]) -> bool:
    for path, expected in (query or {}).items():
        actual = _get(document, path, _MISSING)
        if isinstance(expected, dict) and any(str(key).startswith("$") for key in expected):
            for operator, operand in expected.items():
                if operator == "$in" and actual not in operand:
                    return False
                if operator == "$nin" and actual in operand:
                    return False
                if operator == "$ne" and actual == operand:
                    return False
                if operator == "$eq" and actual != operand:
                    return False
                if operator == "$exists" and bool(actual is not _MISSING) != bool(operand):
                    return False
        elif actual is _MISSING or actual != expected:
            return False
    return True


def _project(document: Dict[str, Any], projection: Optional[Dict[str, int]]) -> Dict[str, Any]:
    result = copy.deepcopy(document)
    if not projection:
        return result
    included = [path for path, enabled in projection.items() if enabled and path != "_id"]
    if included:
        result = {}
        for path in included:
            value = _get(document, path, _MISSING)
            if value is not _MISSING:
                _set(result, path, value)
        return result
    for path, enabled in projection.items():
        if not enabled:
            _delete(result, path)
    return result


class InMemoryCursor:
    def __init__(self, documents: Iterable[Dict[str, Any]]):
        self._documents = [copy.deepcopy(document) for document in documents]

    def sort(self, key: str, direction: int = 1):
        reverse = direction < 0
        self._documents.sort(
            key=lambda item: (_get(item, key, None) is None, _get(item, key, None)), reverse=reverse
        )
        return self

    async def to_list(self, length: int):
        return copy.deepcopy(self._documents[:length])


@dataclass
class WriteResult:
    matched_count: int = 0
    modified_count: int = 0
    deleted_count: int = 0
    inserted_id: Optional[str] = None


class InMemoryCollection:
    def __init__(self):
        self._documents: List[Dict[str, Any]] = []

    async def count_documents(self, query: Optional[Dict[str, Any]] = None) -> int:
        return len([document for document in self._documents if _matches(document, query)])

    async def insert_one(self, document: Dict[str, Any]) -> WriteResult:
        stored = copy.deepcopy(document)
        stored.setdefault("_id", f"memory-{len(self._documents) + 1}")
        self._documents.append(stored)
        return WriteResult(inserted_id=stored["_id"])

    async def insert_many(self, documents: Iterable[Dict[str, Any]]):
        ids = []
        for document in documents:
            result = await self.insert_one(document)
            ids.append(result.inserted_id)
        return type("InsertManyResult", (), {"inserted_ids": ids})()

    def find(self, query: Optional[Dict[str, Any]] = None,
             projection: Optional[Dict[str, int]] = None) -> InMemoryCursor:
        return InMemoryCursor(_project(document, projection) for document in self._documents
                              if _matches(document, query))

    async def find_one(self, query: Optional[Dict[str, Any]] = None,
                       projection: Optional[Dict[str, int]] = None,
                       sort: Optional[List[tuple[str, int]]] = None):
        documents = [document for document in self._documents if _matches(document, query)]
        for key, direction in reversed(sort or []):
            documents.sort(key=lambda item: (_get(item, key, None) is None, _get(item, key, None)),
                           reverse=direction < 0)
        return _project(documents[0], projection) if documents else None

    async def update_one(self, query: Dict[str, Any], update: Dict[str, Any],
                         upsert: bool = False) -> WriteResult:
        for document in self._documents:
            if _matches(document, query):
                for path, value in update.get("$set", {}).items():
                    _set(document, path, value)
                return WriteResult(matched_count=1, modified_count=1)
        if upsert:
            document = {key: value for key, value in query.items() if not isinstance(value, dict)}
            for path, value in update.get("$set", {}).items():
                _set(document, path, value)
            await self.insert_one(document)
            return WriteResult(matched_count=0, modified_count=0)
        return WriteResult()

    async def update_many(self, query: Dict[str, Any], update: Dict[str, Any]) -> WriteResult:
        matched = 0
        for document in self._documents:
            if _matches(document, query):
                matched += 1
                for path, value in update.get("$set", {}).items():
                    _set(document, path, value)
        return WriteResult(matched_count=matched, modified_count=matched)

    async def delete_many(self, query: Optional[Dict[str, Any]] = None) -> WriteResult:
        before = len(self._documents)
        self._documents = [document for document in self._documents if not _matches(document, query)]
        return WriteResult(deleted_count=before - len(self._documents))

    async def replace_one(self, query: Dict[str, Any], replacement: Dict[str, Any],
                          upsert: bool = False) -> WriteResult:
        for index, document in enumerate(self._documents):
            if _matches(document, query):
                stored = copy.deepcopy(replacement)
                stored.setdefault("_id", document.get("_id", f"memory-{index + 1}"))
                self._documents[index] = stored
                return WriteResult(matched_count=1, modified_count=1)
        if upsert:
            await self.insert_one(replacement)
        return WriteResult()


class InMemoryDatabase:
    def __init__(self):
        self._collections: Dict[str, InMemoryCollection] = {}

    def __getitem__(self, name: str) -> InMemoryCollection:
        return self._collections.setdefault(name, InMemoryCollection())

    def __getattr__(self, name: str) -> InMemoryCollection:
        if name.startswith("_"):
            raise AttributeError(name)
        return self[name]


class InMemoryClient:
    def __init__(self):
        self.database = InMemoryDatabase()

    def __getitem__(self, _name: str) -> InMemoryDatabase:
        return self.database

    def close(self) -> None:
        return None
