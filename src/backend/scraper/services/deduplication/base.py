from abc import ABC, abstractmethod


class DataValidationError(Exception):
    """Exception raised when data validation fails during deduplication processing."""

    pass


class Extractor[T, U](ABC):
    @abstractmethod
    def extract(self, data: T) -> U:
        pass
